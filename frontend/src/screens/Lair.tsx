import { useEffect, useRef, useState } from "react";
import { sprite } from "../assets";
import { PrivateValue } from "../components/PrivateValue";
import { useWallet } from "../wallet";
import { EXPLORER, FAUCET_URL } from "../config";
import { Action, MAX_ROUNDS, Phase, ZERO_HANDLE } from "../game/chain";
import { actionLabel } from "../game/confession";
import { SEAT_SPRITES, short } from "../game/seats";
import { sound } from "../audio/sound";
import { useLoop } from "../audio/useSound";
import { flyCoins, wakeShake } from "../fx/juice";
import type { Flight, Move, RoundResult, useMatchGame } from "../game/useMatchGame";

type Game = ReturnType<typeof useMatchGame>;

const MOODS = [
  { label: "Calm", text: "Deep asleep. There is room for plenty more noise.", sprite: "dragon-asleep", tone: "calm" },
  { label: "Stirring", text: "One eye is twitching. Careful now.", sprite: "dragon-peek", tone: "stirring" },
  {
    label: "About to wake",
    text: "Smoke from the nostrils. Very little noise left.",
    sprite: "dragon-stirring",
    tone: "danger",
  },
] as const;

export function Lair({ game }: { game: Game }) {
  const { state, me, flight, result, queued, notice, canAct } = game;
  const [amount, setAmount] = useState(3);
  const wallet = useWallet();
  const controlsRef = useRef<HTMLElement>(null);
  const hoardRef = useRef<HTMLElement>(null);
  const bagRef = useRef<HTMLImageElement>(null);
  const lairRef = useRef<HTMLElement>(null);
  const fx = useLairFx(game, lairRef);

  /** Your own move: which kind of move it was may show and sound; how many coins you grabbed never does. */
  function play(move: Move) {
    if (move.kind === "grab") {
      // Same sound and animation for 1 to 5 coins: the amount stays secret even from onlookers.
      sound.grab();
      flyCoins(hoardRef.current, bagRef.current);
    } else if (move.kind === "peek") sound.pageFlip();
    else sound.footsteps();
    game.act(move);
  }

  // Encrypt the selected amount ahead of time, so pressing Grab can send at once.
  const { prepareGrab, canAct: open } = game;
  useEffect(() => {
    if (open) prepareGrab(amount);
  }, [open, amount, prepareGrab]);

  // On a phone the waiting panel pushes the buttons below the fold: bring them back once the
  // round is verified and the next move is open.
  const verifiedRound = flight?.step === "verified" ? flight.round : null;
  useEffect(() => {
    const el = controlsRef.current;
    if (verifiedRound === null || !el) return;
    const r = el.getBoundingClientRect();
    if (r.bottom > window.innerHeight) el.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [verifiedRound]);

  if (!state || !me) return null;
  const { match } = state;
  const ghosts = state.seats.filter((s) => s.isGhost);
  const mySeat = state.seats.indexOf(me);
  const mySprite = game.multi ? SEAT_SPRITES[mySeat] : "thief-teal";

  // Public information only: the round's public wake result and whether a round is being resolved.
  const wokeKnown = match.woke || (result?.round === match.round && result.woke);
  const resolving = flight !== null && flight.step !== "verified";
  // While the dragon listens its eye half opens. "Listening" starts only once the round is publicly pending.
  const dragon = wokeKnown ? "dragon-awake" : fx.listening ? "dragon-peek" : "dragon-asleep";

  // A quiet, verified round means the next one has effectively begun, even before finalizeRound lands.
  const quietAhead = match.phase === Phase.AwaitingRound && result?.round === match.round && !result.woke;
  const roundLabel = Math.min(match.round + (quietAhead ? 1 : 0), MAX_ROUNDS);

  return (
    <main className={`lair ${fx.listening ? "lair-listening" : ""}`} ref={lairRef}>
      <div className="round-sign">
        <span>
          Round {roundLabel} <small>of {MAX_ROUNDS}</small>
        </span>
      </div>

      <section className={`stage ${wokeKnown ? "stage-awake" : ""}`} aria-label="The lair">
        <div className="stage-backdrop" style={{ ["--cave" as string]: `url(${sprite("cave")})` }} aria-hidden />
        <figure className="actor actor-you">
          <img src={sprite(me.fled ? `${mySprite}-run` : mySprite)} alt="" />
          <figcaption>{me.fled ? "You (escaped)" : "You"}</figcaption>
        </figure>
        <figure className={`dragon ${resolving ? "dragon-listening" : ""}`} ref={hoardRef}>
          {!wokeKnown && !fx.listening && (
            <div className="zzz" aria-hidden>
              <span>z</span>
              <span>z</span>
              <span>Z</span>
            </div>
          )}
          <img src={sprite(dragon)} alt={wokeKnown ? "The dragon is awake" : "The dragon is asleep"} />
        </figure>
        {game.multi && (
          <div className="ghosts rivals">
            {state.seats.map((s, i) =>
              s === me ? null : (
                <figure key={i} className="actor actor-rival">
                  <img src={sprite(s.fled ? `${SEAT_SPRITES[i]}-run` : SEAT_SPRITES[i])} alt="" />
                  <figcaption>
                    {short(s.player)} <span className="badge">{rivalStatus(s, match.phase)}</span>
                  </figcaption>
                </figure>
              ),
            )}
          </div>
        )}
        {ghosts.length > 0 && (
          <div className="ghosts">
            {ghosts.map((_, i) => (
              <figure key={i} className="actor actor-ghost">
                <img src={sprite(i === 0 ? "ghost" : "ghost-run")} alt="" />
                <figcaption>
                  Ghost {i + 1} <span className="badge">still here?</span>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>

      {flight && <WaitSteps flight={flight} result={result} multi={game.multi} onRetry={game.retryListen} />}
      {game.multi && match.phase === Phase.Acting && <TurnClock game={game} />}
      {!flight && result && result.round === match.round - 1 && <RoundChip result={result} />}
      {result && result.submit !== "done" && flight?.step === "verified" && (
        <ProofStatus
          result={result}
          queued={queued}
          isSession={wallet.isSession || wallet.helperReady}
          onRetry={game.retryRound}
          onCancelQueued={game.cancelQueued}
        />
      )}
      {notice && (
        <div className="banner banner-error" role="alert">
          <span>{notice}</span>
          {/ETH/.test(notice) && (
            <a className="btn btn-small" href={FAUCET_URL} target="_blank" rel="noreferrer">
              Get test ETH
            </a>
          )}
        </div>
      )}

      <section className="controls" ref={controlsRef}>
        <div className="bag-panel">
          <img src={sprite("sack-full")} alt="" ref={bagRef} />
          <div>
            <h3>Your bag</h3>
            <PrivateValue handle={me.bag} lockedLabel="Show my bag">
              {(v) => (
                <p className="bag-value">
                  {v} <small>coins</small>
                </p>
              )}
            </PrivateValue>
            <p className="hint">Only you can read this.</p>
          </div>
        </div>

        {canAct ? (
          <div className="action-panel">
            <div className="chips" role="radiogroup" aria-label="Coins to grab">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  role="radio"
                  aria-checked={amount === n}
                  className={`chip ${amount === n ? "chip-on" : ""}`}
                  onClick={() => setAmount(n)}
                  style={{ ["--coin" as string]: `url(${sprite("coin")})` }}
                >
                  {n}
                </button>
              ))}
            </div>
            <div className="action-buttons">
              <ActionButton
                kind="grab"
                label={`Grab ${amount}`}
                icon="icon-grab"
                onClick={() => play({ kind: "grab", amount })}
                queued={queued}
              />
              <ActionButton
                kind="peek"
                label={me.peekUsed ? "Peek used" : "Peek"}
                icon="icon-peek"
                disabled={me.peekUsed}
                onClick={() => play({ kind: "peek" })}
                queued={queued}
              />
              <ActionButton
                kind="flee"
                label="Flee"
                icon="icon-flee"
                onClick={() => play({ kind: "flee" })}
                queued={queued}
              />
            </div>
            {queued && (
              <p className="hint">Your move is queued and goes out as soon as the last round's proof is recorded.</p>
            )}
          </div>
        ) : (
          <div className="action-panel action-panel-idle">
            <p>{idleText(game)}</p>
          </div>
        )}
      </section>

      {me.mood !== ZERO_HANDLE && (
        <PeekCard handle={me.mood} round={me.actions.findIndex((a) => a === Action.Peek) + 1} />
      )}

      <RoundLog game={game} />
    </main>
  );
}

/** What everyone can see about another player: whether they moved this round, and which move. */
function rivalStatus(s: Game["me"] & object, phase: number): string {
  if (s.fled) return "escaped";
  if (phase !== Phase.Acting) return "inside";
  return s.action === Action.Grab ? "grabbed" : s.action === Action.Peek ? "peeked" : "thinking…";
}

/** Turn deadline. Once it passes anyone may push the round on; players who have not moved count as fled. */
function TurnClock({ game }: { game: Game }) {
  const { state } = game;
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(t);
  }, []);
  if (!state) return null;
  const left = Math.ceil(state.match.deadline - now);
  const waitingOn = state.seats.filter((s) => !s.isGhost && !s.fled && s.action === Action.None).length;
  if (waitingOn === 0) return null;
  return (
    <div className="turn-clock">
      {left > 0 ? (
        <span>
          Waiting on {waitingOn} {waitingOn === 1 ? "thief" : "thieves"} · {Math.floor(left / 60)}:
          {String(left % 60).padStart(2, "0")} left
        </span>
      ) : (
        <>
          <span>Time is up. Players who have not moved can be counted as fled.</span>
          <button className="btn btn-small" onClick={game.forceResolve}>
            Move on without them
          </button>
        </>
      )}
    </div>
  );
}

/**
 * Sound and motion for the lair. Every input here is public: the round number, whether a round is publicly
 * pending, and the round's public wake result. Never the threshold, a grab amount of someone else, or a mood.
 */
function useLairFx(game: Game, lairRef: React.RefObject<HTMLElement | null>) {
  const { state, flight, result } = game;
  const round = state?.match.round ?? 1;
  const wokeKnown = !!state && (state.match.woke || (result?.round === round && result.woke));
  const listening = flight?.step === "listening";

  useLoop("ambient", true);
  useLoop("snore", !wokeKnown);
  useLoop("heartbeat", listening);
  // Later rounds feel tenser: the heartbeat speeds up with the (public) round number.
  useEffect(() => {
    sound.heartRate = 54 + round * 6;
  }, [round]);

  const heard = useRef(new Set<number>());
  const verdictRound = result ? result.round : null;
  const verdictWoke = result?.woke ?? false;
  useEffect(() => {
    if (verdictRound === null || heard.current.has(verdictRound)) return;
    heard.current.add(verdictRound);
    if (verdictWoke) {
      sound.roar();
      wakeShake(lairRef.current);
    } else sound.sigh();
  }, [verdictRound, verdictWoke, lairRef]);

  return { listening };
}

function idleText(game: Game): string {
  const { state, me, final } = game;
  if (!state || !me) return "";
  if (final || state.match.phase >= Phase.AwaitingFinal) return "Opening the vault for the confession…";
  if (me.fled)
    return game.multi
      ? "You slipped out. Waiting for the others to finish…"
      : "You slipped out. Waiting for the reveal…";
  if (game.flight?.step === "others") return "Your move is in. Waiting for the other thieves…";
  if (game.flight && game.flight.step !== "verified") return "Wait for the dragon…";
  return "Waiting for the round to settle…";
}

function ActionButton(props: {
  kind: Move["kind"];
  label: string;
  icon: string;
  onClick: () => void;
  disabled?: boolean;
  queued: Move | null;
}) {
  const isQueued = props.queued?.kind === props.kind;
  const cls = props.kind === "grab" ? "btn-primary" : props.kind === "peek" ? "btn-secondary" : "btn-danger";
  return (
    <button
      className={`btn ${cls} action-btn`}
      onClick={props.onClick}
      disabled={props.disabled || props.queued !== null}
    >
      <img src={sprite(props.icon)} alt="" />
      {isQueued ? "Queued…" : props.label}
    </button>
  );
}

const STEPS: { key: Flight["step"]; title: string; text: string }[] = [
  { key: "sealing", title: "Sealing your move", text: "Encrypted in your browser and sent to Sepolia." },
  { key: "others", title: "The others decide", text: "The round resolves when every thief still inside has moved." },
  {
    key: "listening",
    title: "The dragon listens",
    text: "The contract adds up the noise and compares it, still encrypted.",
  },
  { key: "verified", title: "Verified", text: "The Zama KMS decrypted only the yes/no answer, with a proof." },
];

function WaitSteps(props: { flight: Flight; result: RoundResult | null; multi: boolean; onRetry: () => void }) {
  const { flight, result, onRetry } = props;
  const steps = props.multi ? STEPS : STEPS.filter((s) => s.key !== "others");
  const current = steps.findIndex((s) => s.key === flight.step);
  const elapsed = useElapsed(flight.step);
  return (
    <section className="wait" aria-live="polite">
      <ol className="wait-steps">
        {steps.map((s, i) => (
          <li key={s.key} className={i < current ? "done" : i === current ? "active" : "todo"}>
            <img
              src={sprite(i < current || (i === current && s.key === "verified") ? "icon-check" : "icon-wait")}
              alt=""
            />
            <div>
              <strong>{s.title}</strong>
              <span>{i === current && flight.detail ? flight.detail : s.text}</span>
            </div>
          </li>
        ))}
      </ol>
      {flight.step === "verified" && result && result.round === flight.round ? (
        <p className={`verdict ${result.woke ? "verdict-woke" : "verdict-quiet"}`}>
          {result.woke ? "The dragon woke up!" : `Round ${result.round}: the dragon sleeps on.`}
        </p>
      ) : (
        <p className="hint">{elapsed}s</p>
      )}
      {flight.error && (
        <p className="private-error">
          {flight.error}{" "}
          <button className="link-button" onClick={onRetry}>
            Try again
          </button>
        </p>
      )}
    </section>
  );
}

function useElapsed(key: string): number {
  const [start] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [key]);
  return Math.max(0, Math.round((now - start) / 1000));
}

function ProofStatus(props: {
  result: RoundResult;
  queued: Move | null;
  isSession: boolean;
  onRetry: () => void;
  onCancelQueued: () => void;
}) {
  const { result } = props;
  const text =
    result.submit === "sending"
      ? props.isSession
        ? "Recording the proof on-chain…"
        : "Recording the proof on-chain: confirm in your wallet."
      : result.submit === "confirming"
        ? "Recording the proof on-chain…"
        : result.submit === "failed"
          ? `Proof not recorded: ${result.error}`
          : "Proof ready to record.";
  return (
    <div className={`proof-status ${result.submit === "failed" ? "proof-failed" : ""}`}>
      <span>{text}</span>
      {result.txHash && (
        <a href={`${EXPLORER}/tx/${result.txHash}`} target="_blank" rel="noreferrer">
          tx
        </a>
      )}
      {(result.submit === "failed" || result.submit === "idle") && (
        <button className="btn btn-small" onClick={props.onRetry}>
          Record proof
        </button>
      )}
      {props.queued && result.submit === "failed" && (
        <button className="link-button" onClick={props.onCancelQueued}>
          Cancel queued move
        </button>
      )}
    </div>
  );
}

function RoundChip({ result }: { result: RoundResult }) {
  return (
    <div className="round-chip">
      <img src={sprite("icon-check")} alt="" />
      Round {result.round}: the dragon slept on. Verified
      {result.txHash && (
        <>
          {" · "}
          <a href={`${EXPLORER}/tx/${result.txHash}`} target="_blank" rel="noreferrer">
            proof
          </a>
        </>
      )}
    </div>
  );
}

function PeekCard({ handle, round }: { handle: `0x${string}`; round: number }) {
  return (
    <section className="peek-card">
      <h3>Your peek{round > 0 ? ` (round ${round})` : ""}</h3>
      <PrivateValue handle={handle} lockedLabel="Read the dragon's mood">
        {(v) => {
          const mood = MOODS[Math.min(v, 2)];
          return (
            <div className={`mood mood-${mood.tone}`}>
              <img src={sprite(mood.sprite)} alt="" />
              <div>
                <strong>{mood.label}</strong>
                <div className="mood-bar">
                  <span style={{ width: `${[25, 60, 95][Math.min(v, 2)]}%` }} />
                </div>
                <p>{mood.text}</p>
              </div>
            </div>
          );
        }}
      </PrivateValue>
      <p className="hint">Measured after everyone's noise that round. Nobody else sees it.</p>
    </section>
  );
}

function RoundLog({ game }: { game: Game }) {
  const { state, me } = game;
  if (!state || !me) return null;
  const played = state.match.phase === Phase.Acting ? state.match.round - 1 : state.match.round;
  if (played < 1) return null;
  return (
    <section className="round-log">
      <h3>So far (public)</h3>
      <ol>
        {Array.from({ length: played }, (_, r) => {
          const woke = state.match.woke && state.match.wakeRound === r + 1;
          const pending = state.match.phase === Phase.AwaitingRound && r + 1 === state.match.round;
          return (
            <li key={r}>
              <span>Round {r + 1}</span>
              <span>
                {state.seats
                  .filter((s) => !s.isGhost)
                  .map(
                    (s) => `${s === me ? "You" : short(s.player)}: ${s.actions[r] ? actionLabel(s.actions[r]) : "out"}`,
                  )
                  .join(" · ")}
              </span>
              <span>{woke ? "The dragon woke" : pending ? "Being resolved" : "Quiet"}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
