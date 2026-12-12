import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useAccount } from "wagmi";
import { sound } from "../audio/sound";
import { confetti } from "../fx/juice";
import { sprite } from "../assets";
import { useWallet } from "../wallet";
import { SEAT_SPRITES } from "../game/seats";
import { EXPLORER } from "../config";
import { Action, Phase, readSettlementTx } from "../game/chain";
import { buildConfession, type ConfessionSeat } from "../game/confession";
import type { useMatchGame } from "../game/useMatchGame";

type Game = ReturnType<typeof useMatchGame>;

export function Confession({ game, onPlayAgain }: { game: Game; onPlayAgain: () => void }) {
  const { address } = useAccount();
  const { state, final } = game;
  if (!state) return null;

  const settled = state.match.phase === Phase.Finished;
  if (!settled && !final) {
    return (
      <main className="confession">
        <section className="wait" aria-live="polite">
          <img className="wait-icon" src={sprite("icon-lock")} alt="" />
          <h2>Opening the vault</h2>
          <p>The KMS is decrypting the threshold and every grab, with a proof. This takes about 10 to 20 seconds.</p>
          {game.notice && <p className="private-error">{game.notice}</p>}
          {game.notice && (
            <button className="btn btn-small" onClick={game.revealNow}>
              Try again
            </button>
          )}
        </section>
      </main>
    );
  }

  const c = buildConfession(state, address, settled ? undefined : final!.values);
  const you = c.seats.find((s) => s.isYou);
  const headline = !you
    ? "The match is over"
    : you.winner
      ? "You got away with the biggest hoard!"
      : !you.escaped
        ? "Caught! The dragon took it all back."
        : you.finalBag === 0
          ? "You escaped, but with an empty bag."
          : state.match.solo
            ? "You escaped, but a ghost hoarded more."
            : "You escaped, but someone hoarded more.";

  const outcome = !you ? "none" : you.winner ? "win" : !you.escaped ? "caught" : "none";

  return (
    <main className="confession">
      <EndingFx id={state.id} outcome={outcome} />
      <header className="confession-head">
        <img src={sprite(c.woke ? "dragon-awake" : "dragon-asleep")} alt="" />
        <div>
          <p className="eyebrow">The confession</p>
          <h1>{headline}</h1>
          <p>
            {c.woke
              ? `The dragon woke in round ${c.wakeRound}.`
              : c.rounds >= 8
                ? "The dragon slept through all eight rounds."
                : `The dragon never woke. The match ended after round ${c.rounds}, once no player was left inside.`}{" "}
            Its threshold was <strong>{c.threshold}</strong> coins of noise.
          </p>
        </div>
      </header>

      <div className="table-wrap">
        <table className="grab-table">
          <thead>
            <tr>
              <th scope="col">Thief</th>
              {Array.from({ length: c.rounds }, (_, r) => (
                <th key={r} scope="col" className={c.woke && c.wakeRound === r + 1 ? "col-woke" : ""}>
                  R{r + 1}
                </th>
              ))}
              <th scope="col">Bag</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            {c.seats.map((s, i) => (
              <tr key={i} className={`${s.isYou ? "row-you" : ""} ${s.winner ? "row-winner" : ""}`}>
                <th scope="row">
                  <img src={sprite(s.isGhost ? "ghost" : state.match.solo ? "thief-teal" : SEAT_SPRITES[i])} alt="" />
                  {s.label}
                </th>
                {s.grabs.map((g, r) => (
                  <td key={r} className={c.woke && c.wakeRound === r + 1 ? "col-woke" : ""}>
                    {cell(s, g, r)}
                  </td>
                ))}
                <td className="bag-cell">{s.finalBag}</td>
                <td>{s.winner ? "Winner" : s.escaped ? "Escaped" : "Caught"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Noise</th>
              {c.noiseByRound.map((n, r) => (
                <td key={r} className={n >= c.threshold ? "noise-over" : ""}>
                  {n}
                </td>
              ))}
              <td colSpan={2}>Threshold {c.threshold}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="hint">
        {state.match.solo
          ? "Noise is the running total of every grab, ghosts included. The dragon wakes the first round it reaches the threshold. Ghosts slip away at random; a 0 means that ghost had already left."
          : "Noise is the running total of every grab. The dragon wakes the first round it reaches the threshold. Now you know who was greedy."}
      </p>

      <FinalizeStatus game={game} settled={settled} />

      <div className="cta">
        <button className="btn btn-primary" onClick={onPlayAgain}>
          {state.match.solo ? "Play again" : "New match with friends"}
        </button>
      </div>
    </main>
  );
}

function cell(s: ConfessionSeat, g: number | null, r: number) {
  if (s.isGhost) return g === 0 ? <span className="cell-gone">left</span> : g;
  const a = s.actions[r];
  if (a === Action.Peek) return <span className="cell-peek">peek</span>;
  if (a === Action.Flee) return <span className="cell-fled">fled</span>;
  if (g === null) return <span className="cell-gone">–</span>;
  return g;
}

function FinalizeStatus({ game, settled }: { game: Game; settled: boolean }) {
  const wallet = useWallet();
  const f = game.final;
  // A match settled from another browser (a friend, or before a reload): find its settlement on-chain.
  const id = game.state?.id;
  const lookup = useQuery({
    queryKey: ["settlement", id?.toString()],
    queryFn: () => readSettlementTx(id!),
    enabled: settled && id !== undefined && !f?.txHash,
    staleTime: Infinity,
  });
  const txHash = f?.txHash ?? lookup.data ?? undefined;
  if (settled && (!f || f.submit === "done" || f.submit === "idle"))
    return (
      <p className="round-chip">
        <img src={sprite("icon-check")} alt="" />
        Settled on-chain with the KMS proof.
        {txHash && (
          <>
            {" "}
            <a href={`${EXPLORER}/tx/${txHash}`} target="_blank" rel="noreferrer">
              View transaction
            </a>
          </>
        )}
      </p>
    );
  if (!f) return null;
  const text =
    f.submit === "sending"
      ? wallet.isSession || wallet.helperReady
        ? "Recording the result on-chain…"
        : "Recording the result on-chain: confirm in your wallet."
      : f.submit === "confirming"
        ? "Recording the result on-chain…"
        : f.submit === "failed"
          ? `Not recorded yet: ${f.error}`
          : "Verified by the KMS. Record it on-chain to settle the match.";
  return (
    <div className={`proof-status ${f.submit === "failed" ? "proof-failed" : ""}`}>
      <span>{text}</span>
      {(f.submit === "idle" || f.submit === "failed") && (
        <button className="btn btn-small" onClick={game.submitFinalMatch}>
          Record result
        </button>
      )}
    </div>
  );
}

const celebrated = new Set<string>();

/** The match is over and the reveal is public: cheer a win, mourn a catch. Once per match per page load. */
function EndingFx({ id, outcome }: { id: bigint; outcome: "win" | "caught" | "none" }) {
  useEffect(() => {
    const key = id.toString();
    if (outcome === "none" || celebrated.has(key)) return;
    celebrated.add(key);
    if (outcome === "win") {
      sound.jingle();
      confetti();
    } else sound.sting();
  }, [id, outcome]);
  return null;
}
