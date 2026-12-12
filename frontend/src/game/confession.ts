import { Action, ZERO_HANDLE, type ActionValue, type MatchState } from "./chain";

export type ConfessionSeat = {
  label: string;
  isGhost: boolean;
  isYou: boolean;
  /** Per round: coins taken (null when no grab was recorded). */
  grabs: (number | null)[];
  actions: ActionValue[];
  fledRound: number;
  /** Ghosts: first round in which the ghost was already gone (0 = never left). */
  goneFromRound: number;
  finalBag: number;
  escaped: boolean;
  winner: boolean;
};

export type Confession = {
  threshold: number;
  rounds: number;
  woke: boolean;
  wakeRound: number;
  noiseByRound: number[];
  seats: ConfessionSeat[];
  topBag: number;
};

/**
 * Builds the end-of-match picture. With `revealed` (threshold, then every recorded grab in the
 * contract's reveal order) it mirrors HushHoard._settle, so the result can be shown as soon as the
 * KMS returns the proof-backed values. Without it, it reads the settled values from the chain.
 */
export function buildConfession(state: MatchState, you: string | undefined, revealed?: number[]): Confession {
  const { match, seats } = state;
  const rounds = match.round;
  let k = 1;
  let ghostNo = 0;

  const out: ConfessionSeat[] = seats.map((s) => {
    const isYou = !s.isGhost && you !== undefined && s.player.toLowerCase() === you.toLowerCase();
    const label = s.isGhost ? `Ghost ${++ghostNo}` : isYou ? "You" : `${s.player.slice(0, 6)}…${s.player.slice(-4)}`;
    const grabs: (number | null)[] = [];
    for (let r = 0; r < rounds; r++) {
      const recorded = s.grabs[r] !== ZERO_HANDLE;
      if (!recorded) grabs.push(null);
      else grabs.push(revealed ? revealed[k++] : s.clearGrabs[r]);
    }
    const finalBag = grabs.reduce<number>((a, b) => a + (b ?? 0), 0);
    const goneIdx = s.isGhost ? grabs.findIndex((g) => g === 0) : -1;
    const insideAtEnd = s.isGhost ? (grabs[rounds - 1] ?? 0) > 0 : !s.fled;
    const escaped = revealed ? !(match.woke && insideAtEnd) : s.escaped;
    return {
      label,
      isGhost: s.isGhost,
      isYou,
      grabs,
      actions: s.actions.slice(0, rounds),
      fledRound: s.fledRound,
      goneFromRound: goneIdx >= 0 ? goneIdx + 1 : 0,
      finalBag: revealed ? finalBag : s.finalBag,
      escaped,
      winner: false,
    };
  });

  const topBag = Math.max(0, ...out.filter((s) => s.escaped).map((s) => s.finalBag));
  for (const s of out) s.winner = topBag > 0 && s.escaped && s.finalBag === topBag;

  const noiseByRound: number[] = [];
  let noise = 0;
  for (let r = 0; r < rounds; r++) {
    for (const s of out) noise += s.grabs[r] ?? 0;
    noiseByRound.push(noise);
  }

  return {
    threshold: revealed ? revealed[0] : match.clearThreshold,
    rounds,
    woke: match.woke,
    wakeRound: match.wakeRound,
    noiseByRound,
    seats: out,
    topBag,
  };
}

export function actionLabel(a: ActionValue): string {
  return a === Action.Grab ? "Grab" : a === Action.Peek ? "Peek" : a === Action.Flee ? "Flee" : "–";
}
