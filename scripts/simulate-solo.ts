/**
 * Monte Carlo balance check for solo mode. Mirrors HushHoard.sol:
 * - threshold T = 8 * 3 seats + random(0..31)
 * - each round the human acts, then each ghost still inside stays with probability 7/8
 *   and, if it stays, grabs random(1..ghostMax)
 * - the dragon wakes when noise >= T; everyone still inside loses
 * - the match ends on waking, when the human has fled, or after round 8 (everyone inside escapes)
 * - the largest non-empty bag among escapees wins; ties share the win
 *
 * Usage: npx ts-node scripts/simulate-solo.ts [games=200000] [seed=1]
 */

type Mood = "calm" | "stirring" | "about to wake";
type Move = { kind: "grab"; amount: number } | { kind: "peek" } | { kind: "flee" };
type Strategy = { name: string; move: (round: number, mood: Mood | undefined) => Move };

const SEATS = 3;
const ROUNDS = 8;
const HUMAN_MAX = 5;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Result = {
  soleWin: boolean;
  sharedWin: boolean;
  caught: boolean;
  dragonWins: boolean;
  bag: number;
  noise: number;
};

function play(strategy: Strategy, ghostMax: number, rnd: () => number): Result {
  const randBelow = (n: number) => Math.floor(rnd() * n); // FHE.randEuint8(n), n a power of 2
  const threshold = 8 * SEATS + randBelow(32);
  let noise = 0;
  let mood: Mood | undefined;
  const human = { bag: 0, fled: false };
  const ghosts = [
    { bag: 0, inside: true },
    { bag: 0, inside: true },
  ];
  let woke = false;

  for (let round = 1; round <= ROUNDS; round++) {
    const move = strategy.move(round, mood);
    let peeked = false;
    if (move.kind === "grab") {
      const take = Math.min(Math.max(move.amount, 1), HUMAN_MAX);
      human.bag += take;
      noise += take;
    } else if (move.kind === "flee") {
      human.fled = true;
    } else {
      peeked = true;
    }

    for (const g of ghosts) {
      g.inside = g.inside && randBelow(8) !== 0;
      const take = g.inside ? randBelow(ghostMax) + 1 : 0;
      g.bag += take;
      noise += take;
    }

    woke = noise >= threshold;
    if (peeked) {
      const margin = woke ? 0 : threshold - noise;
      mood = margin >= 16 ? "calm" : margin >= 8 ? "stirring" : "about to wake";
    }
    if (woke || human.fled) break;
  }

  const entrants = [
    { bag: human.bag, escaped: !(woke && !human.fled), human: true },
    ...ghosts.map((g) => ({ bag: g.bag, escaped: !(woke && g.inside), human: false })),
  ];
  const top = Math.max(0, ...entrants.filter((e) => e.escaped).map((e) => e.bag));
  const winners = top === 0 ? [] : entrants.filter((e) => e.escaped && e.bag === top);
  const humanWins = winners.some((w) => w.human);
  return {
    soleWin: humanWins && winners.length === 1,
    sharedWin: humanWins,
    caught: !entrants[0].escaped,
    dragonWins: winners.length === 0,
    bag: entrants[0].escaped ? human.bag : 0,
    noise,
  };
}

function grabThenFlee(times: number, amount = 5): Strategy {
  return {
    name: times >= ROUNDS ? `grab ${amount} every round` : `grab ${amount} x${times}, then flee`,
    move: (round) => (round <= times ? { kind: "grab", amount } : { kind: "flee" }),
  };
}

const peekGuided: Strategy = {
  name: "grab 5, peek, then 2/1/0 more grabs by mood",
  move: (round, mood) => {
    if (round === 1) return { kind: "grab", amount: 5 };
    if (round === 2) return { kind: "peek" };
    const extra = mood === "calm" ? 2 : mood === "stirring" ? 1 : 0;
    return round - 2 <= extra ? { kind: "grab", amount: 5 } : { kind: "flee" };
  },
};

const strategies: Strategy[] = [...[1, 2, 3, 4, 5, 8].map((n) => grabThenFlee(n)), grabThenFlee(3, 3), peekGuided];

const games = Number(process.argv[2] ?? 200_000);
const seed = Number(process.argv[3] ?? 1);
const pct = (n: number) => `${((100 * n) / games).toFixed(1)}%`.padStart(6);

for (const ghostMax of [4, 8]) {
  console.log(`\nGhost grab random(1..${ghostMax}), ${games} games per strategy, seed ${seed}`);
  console.log(`${"strategy".padEnd(46)} win   (incl. ties) caught  dragon  avg bag`);
  let maxNoise = 0;
  for (const s of strategies) {
    const rnd = mulberry32(seed);
    let sole = 0,
      shared = 0,
      caught = 0,
      dragon = 0,
      bags = 0;
    for (let i = 0; i < games; i++) {
      const r = play(s, ghostMax, rnd);
      if (r.soleWin) sole++;
      if (r.sharedWin) shared++;
      if (r.caught) caught++;
      if (r.dragonWins) dragon++;
      bags += r.bag;
      maxNoise = Math.max(maxNoise, r.noise);
    }
    console.log(
      `${s.name.padEnd(46)}${pct(sole)} ${pct(shared)}      ${pct(caught)}  ${pct(dragon)}  ${(bags / games).toFixed(1).padStart(6)}`,
    );
  }
  const boundSolo = HUMAN_MAX * ROUNDS + 2 * ghostMax * ROUNDS;
  console.log(`max noise observed ${maxNoise}; solo upper bound ${boundSolo} (euint8 max 255)`);
}

const boundMulti = 4 * HUMAN_MAX * ROUNDS;
console.log(`\nMultiplayer upper bound: 4 humans x ${HUMAN_MAX} x ${ROUNDS} rounds = ${boundMulti}`);
