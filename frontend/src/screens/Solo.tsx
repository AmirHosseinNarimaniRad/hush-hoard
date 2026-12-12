import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useAccount } from "wagmi";
import { sprite } from "../assets";
import { Phase, eventsOf, readMatchState, readMatchesOf, sendTx } from "../game/chain";
import { useMatchGame } from "../game/useMatchGame";
import { useWallet, walletErrorMessage } from "../wallet";
import { Confession } from "./Confession";
import { Lair } from "./Lair";

/** Start a new solo match, or resume the latest unfinished one. */
export function SoloHome({ onOpen }: { onOpen: (id: bigint) => void }) {
  const { address } = useAccount();
  const wallet = useWallet();
  const [creating, setCreating] = useState<"wallet" | "block" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = useQuery({
    queryKey: ["open-solo", address],
    enabled: !!address,
    queryFn: async () => {
      const ids = await readMatchesOf(address!);
      for (const id of [...ids].reverse().slice(0, 5)) {
        const s = await readMatchState(id);
        if (s.match.solo && s.match.phase !== Phase.Finished) return s;
      }
      return null;
    },
  });

  async function create() {
    if (!address) return;
    setError(null);
    setCreating("wallet");
    try {
      const receipt = await sendTx("createSolo", [], address, () => setCreating("block"));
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

  const resume = open.data;
  return (
    <main className="solo-home">
      <img className="solo-home-dragon" src={sprite("dragon-asleep")} alt="" />
      <h2>Solo match</h2>
      <p>You and two ghost thieves sneak into the lair for up to eight rounds. Grab, peek once, or flee in time.</p>
      {resume && (
        <div className="resume">
          <p>
            You have an unfinished match (#{resume.id.toString()}, round {resume.match.round}).
          </p>
          <button className="btn btn-secondary" onClick={() => onOpen(resume.id)}>
            Resume match #{resume.id.toString()}
          </button>
        </div>
      )}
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
            ? "Opening the lair…"
            : "Start a new match"}
      </button>
      <p className="hint">
        {wallet.isSession
          ? wallet.isLowBalance
            ? "Fund the Quick play wallet above to start."
            : "Quick play signs for you: no wallet popups. Sepolia test ETH only."
          : wallet.helperReady
            ? "MetaMask asks to confirm each move; your helper wallet records the proofs. Sepolia test ETH only."
            : "MetaMask asks to confirm each move and each round's proof. Fund a helper above to halve that."}
      </p>
      {error && (
        <p className="private-error" role="alert">
          {error}
        </p>
      )}
    </main>
  );
}

export function SoloMatch({ id, onPlayAgain }: { id: bigint; onPlayAgain: () => void }) {
  const game = useMatchGame(id);
  const { address } = useAccount();

  if (game.loading) return <main className="placeholder">Reading match #{id.toString()} from Sepolia…</main>;
  if (game.loadError || !game.state)
    return (
      <main className="placeholder">
        <h2>Match not found</h2>
        <p>Match #{id.toString()} could not be read from the contract.</p>
        <button className="btn btn-secondary" onClick={onPlayAgain}>
          Back
        </button>
      </main>
    );
  if (!game.me)
    return (
      <main className="placeholder">
        <h2>Not your match</h2>
        <p>
          {address ? "The connected wallet has no seat in this match." : "Connect the wallet that played this match."}
        </p>
        <button className="btn btn-secondary" onClick={onPlayAgain}>
          Back
        </button>
      </main>
    );
  if (game.state.match.phase >= Phase.AwaitingFinal || game.final)
    return <Confession game={game} onPlayAgain={onPlayAgain} />;
  return <Lair game={game} />;
}
