import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useAccount } from "wagmi";
import { sprite } from "../assets";
import { MAX_SEATS, Phase, eventsOf, readMatchState, readMatchesOf, sendTx, type MatchState } from "../game/chain";
import { useMatchGame } from "../game/useMatchGame";
import { SEAT_SPRITES, inviteLink, short } from "../game/seats";
import { useWallet, walletErrorMessage } from "../wallet";
import { Confession } from "./Confession";
import { Lair } from "./Lair";

function same(a: string | undefined, b: string | undefined): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}

/** Create a lobby, or open one from a code or link. */
export function FriendsHome({ onOpen }: { onOpen: (id: bigint) => void }) {
  const { address } = useAccount();
  const wallet = useWallet();
  const [creating, setCreating] = useState<"wallet" | "block" | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const mine = useQuery({
    queryKey: ["open-multi", address],
    enabled: !!address,
    queryFn: async () => {
      const ids = await readMatchesOf(address!);
      const out: MatchState[] = [];
      for (const id of [...ids].reverse().slice(0, 8)) {
        const s = await readMatchState(id);
        if (!s.match.solo && s.match.phase !== Phase.Finished) out.push(s);
      }
      return out;
    },
  });

  async function create() {
    if (!address) return;
    setError(null);
    setCreating("wallet");
    try {
      const receipt = await sendTx("createMatch", [], address, () => setCreating("block"));
      const ev = eventsOf(receipt).find((e) => e.eventName === "MatchCreated");
      if (!ev || ev.eventName !== "MatchCreated")
        throw new Error("Match created, but its id was not found in the receipt.");
      onOpen(ev.args.id);
    } catch (e) {
      setError(walletErrorMessage(e));
    } finally {
      setCreating(null);
    }
  }

  function openCode(e: React.FormEvent) {
    e.preventDefault();
    const m = code.trim().match(/(\d+)\s*$/);
    if (!m) return setError("Paste an invite link or type a match number.");
    onOpen(BigInt(m[1]));
  }

  return (
    <main className="solo-home friends-home">
      <div className="friends-art" aria-hidden>
        {SEAT_SPRITES.map((s) => (
          <img key={s} src={sprite(s)} alt="" />
        ))}
      </div>
      <h2>Play with friends</h2>
      <p>
        Two to four thieves share one dragon. Everyone sees <em>that</em> you grabbed, nobody sees <em>how much</em>.
        Talk, bluff, and get out before someone else's greed wakes it.
      </p>
      <button
        className="btn btn-primary"
        onClick={create}
        disabled={creating !== null || !address || wallet.isLowBalance}
      >
        {creating === "wallet"
          ? wallet.isSession
            ? "Signing…"
            : "Confirm in your wallet…"
          : creating === "block"
            ? "Opening the lobby…"
            : "Create a match"}
      </button>

      <form className="join-form" onSubmit={openCode}>
        <label htmlFor="join-code">Got an invite?</label>
        <div>
          <input
            id="join-code"
            inputMode="numeric"
            placeholder="Invite link or match number"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button className="btn btn-secondary" type="submit" disabled={!code.trim()}>
            Open
          </button>
        </div>
      </form>

      {mine.data && mine.data.length > 0 && (
        <div className="resume">
          <p>Your open matches</p>
          {mine.data.map((s) => (
            <button key={s.id.toString()} className="btn btn-secondary btn-small" onClick={() => onOpen(s.id)}>
              #{s.id.toString()} · {s.match.phase === Phase.Lobby ? "lobby" : `round ${s.match.round}`}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p className="private-error" role="alert">
          {error}
        </p>
      )}
    </main>
  );
}

/** A multiplayer match: the lobby until the host starts it, then the lair and the confession. */
export function MatchRoom({ id, onLeave }: { id: bigint; onLeave: () => void }) {
  const game = useMatchGame(id);
  if (game.loading) return <main className="placeholder">Reading match #{id.toString()} from Sepolia…</main>;
  if (game.loadError || !game.state)
    return (
      <main className="placeholder">
        <h2>Match not found</h2>
        <p>Match #{id.toString()} could not be read from the contract.</p>
        <button className="btn btn-secondary" onClick={onLeave}>
          Back
        </button>
      </main>
    );
  const { state } = game;
  if (state.match.phase === Phase.Lobby) return <Lobby state={state} />;
  // The confession is public once the match is settled: anyone with the link can read it.
  if (state.match.phase === Phase.Finished) return <Confession game={game} onPlayAgain={onLeave} />;
  if (!game.me)
    return (
      <main className="placeholder">
        <h2>This match already started</h2>
        <p>Match #{id.toString()} is underway without the connected wallet. Ask for a new invite, or start your own.</p>
        <button className="btn btn-secondary" onClick={onLeave}>
          Back
        </button>
      </main>
    );
  if (state.match.phase >= Phase.AwaitingFinal || game.final) return <Confession game={game} onPlayAgain={onLeave} />;
  return <Lair game={game} />;
}

function Lobby({ state }: { state: MatchState }) {
  const { address } = useAccount();
  const wallet = useWallet();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<"join" | "start" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const { match, seats } = state;
  const seated = seats.some((s) => same(s.player, address));
  const isHost = same(match.host, address);
  const full = seats.length >= MAX_SEATS;
  const link = inviteLink(state.id);

  async function send(kind: "join" | "start") {
    if (!address) return;
    setError(null);
    setBusy(kind);
    try {
      await sendTx(kind, [state.id], address);
      await queryClient.invalidateQueries({ queryKey: ["match", state.id.toString()] });
    } catch (e) {
      setError(walletErrorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copy failed. Select the link and copy it by hand.");
    }
  }

  const waitingText = isHost
    ? seats.length < 2
      ? "Send the link to a friend. You can also start alone to try it."
      : "Everyone in? Start when ready: the dragon draws its secret threshold then."
    : seated
      ? "You're in. Waiting for the host to start."
      : full
        ? "This lobby is full."
        : "Take a seat to play.";

  return (
    <main className="solo-home lobby">
      <img className="solo-home-dragon" src={sprite("dragon-asleep")} alt="" />
      <h2>Match #{state.id.toString()} lobby</h2>

      <div className="invite">
        <span>Invite link</span>
        <div className="invite-row">
          <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Invite link" />
          <button className="btn btn-small" onClick={copy}>
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>

      <ol className="lobby-seats">
        {Array.from({ length: MAX_SEATS }, (_, i) => {
          const s = seats[i];
          return (
            <li key={i} className={s ? "taken" : "empty"}>
              <img src={sprite(SEAT_SPRITES[i])} alt="" />
              {s ? (
                <span>
                  {same(s.player, address) ? "You" : short(s.player)}
                  {same(s.player, match.host) && <small className="badge">host</small>}
                </span>
              ) : (
                <span className="hint">Empty seat</span>
              )}
            </li>
          );
        })}
      </ol>

      <p className="hint">{waitingText}</p>
      {!seated && !full && (
        <button
          className="btn btn-primary"
          onClick={() => send("join")}
          disabled={busy !== null || wallet.isLowBalance}
        >
          {busy === "join" ? (wallet.isSession ? "Joining…" : "Confirm in your wallet…") : "Join this match"}
        </button>
      )}
      {isHost && (
        <button className="btn btn-primary" onClick={() => send("start")} disabled={busy !== null}>
          {busy === "start"
            ? wallet.isSession
              ? "Starting…"
              : "Confirm in your wallet…"
            : `Start with ${seats.length} ${seats.length === 1 ? "thief" : "thieves"}`}
        </button>
      )}
      <p className="hint">
        Each round, everyone picks a move; the round resolves when the last one is in. A player who does not move within
        3 minutes can be skipped and counts as fled.
      </p>
      {error && (
        <p className="private-error" role="alert">
          {error}
        </p>
      )}
    </main>
  );
}
