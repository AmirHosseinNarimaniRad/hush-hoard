import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Hex } from "viem";
import { useAccount } from "wagmi";
import { useWallet, walletErrorMessage } from "../wallet";
import { SESSION_ID } from "../config";
import { usePreparedGrabs } from "./preparedGrabs";
import {
  Action,
  MAX_ROUNDS,
  Phase,
  clearOf,
  eventsOf,
  publicDecrypt,
  readMatchState,
  readRevealHandles,
  revertName,
  sendTx,
  type MatchState,
} from "./chain";

export type Move = { kind: "grab"; amount: number } | { kind: "peek" } | { kind: "flee" };
/** "others": your move is in, other players still have to act (multiplayer). */
export type Step = "sealing" | "others" | "listening" | "verified";
export type SubmitState = "idle" | "sending" | "confirming" | "done" | "failed";

export type Flight = {
  move: Move;
  round: number;
  step: Step;
  /** Sub-status shown under the step, e.g. "Confirm in your wallet". */
  detail?: string;
  error?: string;
};

export type RoundResult = {
  round: number;
  woke: boolean;
  proof: Hex;
  submit: SubmitState;
  txHash?: Hex;
  error?: string;
};

export type FinalReveal = {
  values: number[];
  proof: Hex;
  submit: SubmitState;
  txHash?: Hex;
  error?: string;
};

function friendly(error: unknown): string {
  const name = revertName(error);
  if (name === "WrongPhase") return "The match moved on in the meantime. Refreshing.";
  if (name === "PeekAlreadyUsed") return "You already used your peek in this match.";
  const msg = walletErrorMessage(error);
  if (/insufficient funds/i.test(msg)) return "Not enough Sepolia ETH for this transaction.";
  return msg;
}

export function useMatchGame(id: bigint) {
  const sdk = useZamaSDK();
  const { address, connector } = useAccount();
  const signHint = connector?.id === SESSION_ID ? "Signing…" : "Confirm in your wallet";
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["match", id.toString()],
    queryFn: () => readMatchState(id),
    // Multiplayer polls faster: other players' moves only show up through polling.
    refetchInterval: (q) => (q.state.data && !q.state.data.match.solo ? 3_000 : 8_000),
    // Keep following other players while this tab is in the background (players switch to chat to bluff).
    refetchIntervalInBackground: true,
  });
  const state = query.data;
  const multi = state ? !state.match.solo : false;
  // Latest state for async code: a queued move starts right after a refresh, before React re-renders.
  const stateRef = useRef(state);
  stateRef.current = state;

  const [flight, setFlight] = useState<Flight | null>(null);
  const [result, setResult] = useState<RoundResult | null>(null);
  const [queued, setQueued] = useState<Move | null>(null);
  const [final, setFinal] = useState<FinalReveal | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Refs mirror state for async sequencing without stale closures.
  const resultRef = useRef<RoundResult | null>(null);
  const finalRef = useRef<FinalReveal | null>(null);
  const queuedRef = useRef<Move | null>(null);
  const busy = useRef(new Set<string>());
  const grabs = usePreparedGrabs(address);
  const wallet = useWallet();
  /** MetaMask mode with a funded helper: proofs are sent from the helper, without a popup. */
  const relay = useRef(false);
  relay.current = !wallet.isSession && wallet.helperReady;
  /** Proofs can be recorded without a popup: Quick play, or MetaMask with a funded helper. */
  const autoSign = useRef(false);
  autoSign.current = connector?.id === SESSION_ID || relay.current;
  /** Set when this tab drove the match into the reveal, so the result is recorded without a click. */
  const autoReveal = useRef(false);

  const putResult = (r: RoundResult | null) => {
    resultRef.current = r;
    setResult(r);
  };
  const putFinal = (f: FinalReveal | null) => {
    finalRef.current = f;
    setFinal(f);
  };
  const putQueued = (m: Move | null) => {
    queuedRef.current = m;
    setQueued(m);
  };

  const refresh = useCallback(async (): Promise<MatchState> => {
    const fresh = await readMatchState(id);
    queryClient.setQueryData(["match", id.toString()], fresh);
    return fresh;
  }, [id, queryClient]);

  // ---------------------------------------------------------------- reveal

  const submitFinalMatch = useCallback(async () => {
    const f = finalRef.current;
    if (!f || !address || busy.current.has("finalizeMatch")) return;
    busy.current.add("finalizeMatch");
    putFinal({ ...f, submit: "sending", error: undefined });
    try {
      const receipt = await sendTx(
        "finalizeMatch",
        [id, f.values, f.proof],
        address,
        (hash) => putFinal({ ...f, submit: "confirming", txHash: hash }),
        relay.current,
      );
      putFinal({ ...f, submit: "done", txHash: receipt.transactionHash });
      await refresh();
    } catch (error) {
      const fresh = await refresh().catch(() => undefined);
      if (fresh?.match.phase === Phase.Finished) putFinal({ ...f, submit: "done" });
      else putFinal({ ...f, submit: "failed", error: friendly(error) });
    } finally {
      busy.current.delete("finalizeMatch");
    }
  }, [address, id, refresh]);

  const startReveal = useCallback(
    async (auto: boolean) => {
      if (finalRef.current || busy.current.has("reveal")) return;
      busy.current.add("reveal");
      try {
        const handles = await readRevealHandles(id);
        const res = await publicDecrypt(sdk, handles, (n) => setNotice(`Opening the vault… (retry ${n})`));
        setNotice(null);
        const values = handles.map((h) => Number(clearOf(res.clearValues, h) as bigint));
        putFinal({ values, proof: res.decryptionProof, submit: "idle" });
        // After a page refresh, wait for a click instead of opening the wallet unprompted (unless nothing pops up).
        if (auto || autoReveal.current || autoSign.current) await submitFinalMatch();
      } catch (error) {
        setNotice(`Could not open the vault: ${friendly(error)}`);
      } finally {
        busy.current.delete("reveal");
      }
    },
    [id, sdk, submitFinalMatch],
  );

  // ---------------------------------------------------------------- rounds

  const runMoveRef = useRef<(m: Move) => Promise<void>>(async () => {});

  const submitRound = useCallback(async () => {
    const r = resultRef.current;
    if (!r || !address || r.submit === "done" || busy.current.has("finalizeRound")) return;
    busy.current.add("finalizeRound");
    putResult({ ...r, submit: "sending", error: undefined });
    let ok = false;
    try {
      const receipt = await sendTx(
        "finalizeRound",
        [id, r.woke, r.proof],
        address,
        (hash) => putResult({ ...r, submit: "confirming", txHash: hash }),
        relay.current,
      );
      putResult({ ...r, submit: "done", txHash: receipt.transactionHash });
      ok = true;
    } catch (error) {
      // Someone else (or a retry) may have recorded it already.
      const fresh = await refresh().catch(() => undefined);
      const moved = fresh && (fresh.match.phase !== Phase.AwaitingRound || fresh.match.round !== r.round);
      if (moved) {
        putResult({ ...r, submit: "done" });
        ok = true;
      } else putResult({ ...r, submit: "failed", error: friendly(error) });
    } finally {
      busy.current.delete("finalizeRound");
    }
    if (!ok) return;

    autoReveal.current = true; // the refresh below may start the reveal from the recovery effect
    const fresh = await refresh();
    if (fresh.match.phase === Phase.AwaitingFinal) {
      putQueued(null);
      await startReveal(true);
    } else if (fresh.match.phase === Phase.Acting && queuedRef.current) {
      const next = queuedRef.current;
      putQueued(null);
      await runMoveRef.current(next);
    }
  }, [address, id, refresh, startReveal]);

  const listen = useCallback(
    async (round: number, handle: Hex, auto: boolean) => {
      const key = `listen-${round}`;
      if (busy.current.has(key)) return;
      busy.current.add(key);
      try {
        const res = await publicDecrypt(sdk, [handle], (n) =>
          setFlight((f) => (f ? { ...f, detail: `The relayer is still working… (retry ${n})` } : f)),
        );
        const woke = Boolean(clearOf(res.clearValues, handle));
        putResult({ round, woke, proof: res.decryptionProof, submit: "idle" });
        setFlight((f) => (f ? { ...f, step: "verified", detail: undefined } : f));
        if (auto) await submitRound();
        else if (autoSign.current) {
          // Another player's move closed the round. Their tab records the proof; if it has not
          // landed after a while (they closed the tab, say), record it from here.
          setTimeout(() => {
            const r = resultRef.current;
            const s = stateRef.current;
            if (r?.round === round && r.submit === "idle" && s?.match.phase === Phase.AwaitingRound) void submitRound();
          }, 12_000);
        }
      } catch (error) {
        setFlight((f) => (f ? { ...f, error: friendly(error) } : f));
      } finally {
        busy.current.delete(key);
      }
    },
    [sdk, submitRound],
  );

  const runMove = useCallback(
    async (move: Move) => {
      const current = stateRef.current;
      if (!address || !current) return;
      const round = current.match.round;
      setNotice(null);
      setFlight({ move, round, step: "sealing", detail: move.kind === "grab" ? "Encrypting your grab…" : undefined });
      try {
        let receipt;
        const onSent = () => setFlight((f) => (f ? { ...f, detail: "Waiting for the block…" } : f));
        if (move.kind === "grab") {
          const { enc } = await grabs.take(move.amount, address);
          setFlight((f) => (f ? { ...f, detail: signHint } : f));
          receipt = await sendTx("grab", [id, enc.encryptedValues[0], enc.inputProof], address, onSent);
        } else {
          setFlight((f) => (f ? { ...f, detail: signHint } : f));
          receipt = await sendTx(move.kind, [id], address, onSent);
        }
        const pending = eventsOf(receipt).find((e) => e.eventName === "RoundPending");
        const fresh = await refresh();
        if (!pending || pending.eventName !== "RoundPending") {
          // Multiplayer: the round resolves once every player still inside has acted.
          if (!fresh.match.solo && fresh.match.phase === Phase.Acting && fresh.match.round === round)
            return setFlight((f) => (f ? { ...f, step: "others", detail: undefined } : f));
          return setFlight(null);
        }
        setFlight((f) => (f ? { ...f, round: pending.args.round, step: "listening", detail: undefined } : f));
        await listen(pending.args.round, pending.args.wokeHandle, true);
      } catch (error) {
        const msg = friendly(error);
        setFlight(null);
        setNotice(msg);
        refresh().catch(() => {});
      }
    },
    [address, grabs, id, listen, refresh, signHint],
  );
  runMoveRef.current = runMove;

  /** After the turn deadline anyone may move the round on; players who did not act count as fled. */
  const forceResolve = useCallback(async () => {
    if (!address || busy.current.has("force")) return;
    busy.current.add("force");
    setNotice(null);
    try {
      const receipt = await sendTx("forceResolve", [id], address, undefined, relay.current);
      const pending = eventsOf(receipt).find((e) => e.eventName === "RoundPending");
      await refresh();
      if (pending && pending.eventName === "RoundPending") {
        const round = pending.args.round;
        setFlight({ move: { kind: "peek" }, round, step: "listening" });
        await listen(round, pending.args.wokeHandle, true);
      }
    } catch (error) {
      setNotice(friendly(error));
    } finally {
      busy.current.delete("force");
    }
  }, [address, id, listen, refresh]);

  /** Player input. Queues the move while the previous round's proof is being recorded. */
  const act = useCallback(
    (move: Move) => {
      const r = resultRef.current;
      const awaiting = state?.match.phase === Phase.AwaitingRound;
      if (awaiting || (r && r.submit !== "done")) {
        putQueued(move);
        if (r && (r.submit === "idle" || r.submit === "failed")) void submitRound();
        return;
      }
      void runMove(move);
    },
    [runMove, state?.match.phase, submitRound],
  );

  // ---------------------------------------------------------------- recovery after refresh

  useEffect(() => {
    if (!state) return;
    const { phase, round, wokeHandle } = state.match;
    const mine = state.seats.find((s) => !s.isGhost && address && s.player.toLowerCase() === address.toLowerCase());
    const waitingOthers = flight?.step === "others";
    if (waitingOthers && (phase !== Phase.Acting || round !== flight.round) && phase !== Phase.AwaitingRound) {
      // The round was resolved and recorded between two polls: nothing left to show for it.
      setFlight(null);
      return;
    }
    if (phase === Phase.Acting && !flight && mine && !mine.fled && mine.action !== Action.None) {
      // Back after a refresh, with this round's move already in.
      setFlight({ move: { kind: "peek" }, round, step: "others" });
      return;
    }
    if (phase === Phase.AwaitingRound && (!flight || waitingOthers) && resultRef.current?.round !== round) {
      // A round was submitted (maybe before a refresh) but not recorded: decrypt it again.
      setFlight({ move: { kind: "peek" }, round, step: "listening", detail: "Picking up where you left off" });
      void listen(round, wokeHandle, false);
    }
    if (phase === Phase.AwaitingFinal && !finalRef.current) void startReveal(false);
  }, [state, flight, listen, startReveal, address]);

  // Someone else recorded this round's proof: the chain has moved on, so ours is done too.
  useEffect(() => {
    const r = resultRef.current;
    if (!state || !r || r.submit === "done" || busy.current.has("finalizeRound")) return;
    const { phase, round } = state.match;
    // Only trust forward movement: a poll that started before our move can still return the old round.
    if (round > r.round || phase >= Phase.AwaitingFinal) putResult({ ...r, submit: "done" });
  }, [state]);

  // Release a queued move once the chain is open for moves and no proof is still on its way. Covers the case where
  // the move was queued from a render that still showed the previous round, after its proof had already landed.
  useEffect(() => {
    const next = queuedRef.current;
    const r = resultRef.current;
    if (!state || !next || busy.current.has("finalizeRound")) return;
    if (state.match.phase === Phase.Acting && (!r || r.submit === "done")) {
      putQueued(null);
      void runMoveRef.current(next);
    }
  }, [state, result, queued]);

  // Clear the waiting panel once a round has been verified and recorded.
  useEffect(() => {
    if (flight?.step === "verified" && result?.round === flight.round && result.submit === "done") {
      const t = setTimeout(() => setFlight(null), 1500);
      return () => clearTimeout(t);
    }
  }, [flight, result]);

  const me = state?.seats.find((s) => !s.isGhost && address && s.player.toLowerCase() === address.toLowerCase());
  const lastRoundPending = state?.match.phase === Phase.AwaitingRound && state.match.round === MAX_ROUNDS;
  const isOver = state
    ? state.match.phase >= Phase.AwaitingFinal ||
      final !== null ||
      (result?.round === state.match.round && result.woke) ||
      !!me?.fled ||
      lastRoundPending
    : false;
  const canAct =
    !!state &&
    !!me &&
    !isOver &&
    !flight?.error &&
    (flight === null || flight.step === "verified") &&
    ((state.match.phase === Phase.Acting && me.action === Action.None) || state.match.phase === Phase.AwaitingRound) &&
    state.match.round <= MAX_ROUNDS;

  const deadlinePassed = !!state && state.match.phase === Phase.Acting && Date.now() / 1000 > state.match.deadline;

  return {
    state,
    me,
    multi,
    deadlinePassed,
    forceResolve,
    loading: query.isLoading,
    loadError: query.error,
    flight,
    result,
    queued,
    final,
    notice,
    isOver,
    canAct,
    act,
    cancelQueued: () => putQueued(null),
    prepareGrab: grabs.prepare,
    retryRound: submitRound,
    retryListen: () => {
      if (!state) return;
      setFlight((f) => (f ? { ...f, error: undefined } : f));
      void listen(state.match.round, state.match.wokeHandle, false);
    },
    submitFinalMatch,
    revealNow: () => startReveal(false),
    refresh,
  };
}
