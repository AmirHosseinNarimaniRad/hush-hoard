/**
 * Every sound in Hush Hoard is synthesized here with the Web Audio API: no audio files, no third-party samples.
 *
 * Rule: nothing played here may depend on a secret value. Callers trigger sounds only from public information
 * (round number, the public wake result, the end-of-match reveal) or from the player's own action.
 */

export type LoopName = "ambient" | "snore" | "heartbeat";

const MUTE_KEY = "hush-hoard.muted.v1";
const MASTER_VOLUME = 0.32;

type Stop = () => void;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private echo: GainNode | null = null;
  private white: AudioBuffer | null = null;
  private brown: AudioBuffer | null = null;
  private wanted = new Map<LoopName, number>();
  private running = new Map<LoopName, Stop>();
  private listeners = new Set<() => void>();
  muted: boolean;
  /** Heartbeat tempo in beats per minute; set from the public round number. */
  heartRate = 60;
  /** Count of one-shot sounds played, for tests in the console. */
  played: string[] = [];

  constructor() {
    this.muted = typeof localStorage !== "undefined" && localStorage.getItem(MUTE_KEY) === "1";
    if (typeof window === "undefined") return;
    // Browsers only allow audio after a user gesture: start on the first click or key press.
    const unlock = () => {
      if (this.unlock()) {
        window.removeEventListener("pointerdown", unlock, true);
        window.removeEventListener("keydown", unlock, true);
      }
    };
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
  }

  get unlocked(): boolean {
    return this.ctx !== null;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    try {
      localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
    } catch {
      /* private mode: not remembered */
    }
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, this.ctx.currentTime, 0.05);
    this.syncLoops();
    this.listeners.forEach((fn) => fn());
  }

  private unlock(): boolean {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return true;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return true; // no Web Audio: stay silent
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : MASTER_VOLUME;
    this.master.connect(ctx.destination);

    // A cave echo that some sounds send to.
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.23;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.32;
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 1800;
    this.echo = ctx.createGain();
    this.echo.gain.value = 0.5;
    this.echo.connect(delay);
    delay.connect(tone);
    tone.connect(feedback);
    feedback.connect(delay);
    tone.connect(this.master);

    this.white = noiseBuffer(ctx, 2, false);
    this.brown = noiseBuffer(ctx, 4, true);
    if (ctx.state === "suspended") void ctx.resume();
    this.syncLoops();
    this.listeners.forEach((fn) => fn());
    return true;
  }

  // ------------------------------------------------------------------ loops

  /** Reference-counted: a loop runs while at least one component wants it. */
  want(name: LoopName, on: boolean) {
    const n = (this.wanted.get(name) ?? 0) + (on ? 1 : -1);
    this.wanted.set(name, Math.max(0, n));
    this.syncLoops();
  }

  private syncLoops() {
    for (const name of ["ambient", "snore", "heartbeat"] as LoopName[]) {
      const should = !this.muted && this.ctx !== null && (this.wanted.get(name) ?? 0) > 0;
      const stop = this.running.get(name);
      if (should && !stop) this.running.set(name, this.startLoop(name));
      if (!should && stop) {
        stop();
        this.running.delete(name);
      }
    }
  }

  private startLoop(name: LoopName): Stop {
    if (name === "ambient") return this.ambient();
    if (name === "snore") return this.every(4.2, 0.4, () => this.snore());
    let timer = 0;
    const beat = () => {
      this.heartbeat();
      timer = window.setTimeout(beat, 60_000 / this.heartRate);
    };
    beat();
    return () => clearTimeout(timer);
  }

  private every(period: number, first: number, fn: () => void): Stop {
    let interval = 0;
    const timeout = window.setTimeout(() => {
      fn();
      interval = window.setInterval(fn, period * 1000);
    }, first * 1000);
    return () => {
      clearTimeout(timeout);
      clearInterval(interval);
    };
  }

  // ------------------------------------------------------------------ building blocks

  private get ready(): boolean {
    return !!this.ctx && !!this.master && !this.muted && this.ctx.state !== "closed";
  }

  /** A gain node with an attack/release envelope, connected to the master (and optionally the echo). */
  private env(start: number, attack: number, hold: number, release: number, peak: number, echo = false): GainNode {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(peak, start + attack);
    g.gain.setValueAtTime(peak, start + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, start + attack + hold + release);
    g.connect(this.master!);
    if (echo && this.echo) g.connect(this.echo);
    return g;
  }

  private tone(o: {
    type: OscillatorType;
    freq: number;
    to?: number;
    start: number;
    dur: number;
    out: AudioNode;
    glide?: number;
  }) {
    const osc = this.ctx!.createOscillator();
    osc.type = o.type;
    osc.frequency.setValueAtTime(o.freq, o.start);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, o.start + (o.glide ?? o.dur));
    osc.connect(o.out);
    osc.start(o.start);
    osc.stop(o.start + o.dur + 0.05);
    return osc;
  }

  private noise(start: number, dur: number, out: AudioNode, brown = false) {
    const src = this.ctx!.createBufferSource();
    src.buffer = brown ? this.brown : this.white;
    src.loop = true;
    src.connect(out);
    src.start(start, Math.random() * 1.5);
    src.stop(start + dur + 0.05);
    return src;
  }

  private filter(type: BiquadFilterType, freq: number, q: number, out: AudioNode): BiquadFilterNode {
    const f = this.ctx!.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.connect(out);
    return f;
  }

  private log(name: string) {
    this.played.push(name);
    if (this.played.length > 50) this.played.shift();
  }

  // ------------------------------------------------------------------ loops' voices

  private ambient(): Stop {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.07, ctx.currentTime + 2);
    g.connect(this.master!);
    const lp = this.filter("lowpass", 320, 0.7, g);
    const src = ctx.createBufferSource();
    src.buffer = this.brown;
    src.loop = true;
    src.connect(lp);
    src.start();
    // Water drips at random, into the echo.
    let timer = 0;
    const drip = () => {
      if (this.ready) {
        const t = ctx.currentTime;
        const out = this.env(t, 0.004, 0, 0.12, 0.05, true);
        const f = 900 + Math.random() * 900;
        this.tone({ type: "sine", freq: f, to: f * 1.9, start: t, dur: 0.12, glide: 0.08, out });
      }
      timer = window.setTimeout(drip, 2500 + Math.random() * 6000);
    };
    timer = window.setTimeout(drip, 1500);
    return () => {
      clearTimeout(timer);
      g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.3);
      src.stop(ctx.currentTime + 1.5);
    };
  }

  /** One breath: a soft inhale, then a rattling snore. Matches the dragon's 4 s breathing animation. */
  private snore() {
    if (!this.ready) return;
    const t = this.ctx!.currentTime;
    const inhale = this.env(t, 1.2, 0.2, 0.5, 0.045);
    this.noise(t, 2, this.filter("bandpass", 550, 2.5, inhale));

    const s = t + 1.9;
    const out = this.env(s, 0.35, 0.7, 0.9, 0.07);
    // The rattle: a fast tremolo on the snore.
    const trem = this.ctx!.createGain();
    trem.gain.value = 0.6;
    trem.connect(out);
    const lfo = this.ctx!.createOscillator();
    lfo.frequency.value = 23;
    const depth = this.ctx!.createGain();
    depth.gain.value = 0.4;
    lfo.connect(depth);
    depth.connect(trem.gain);
    lfo.start(s);
    lfo.stop(s + 2.1);
    const lp = this.filter("lowpass", 380, 1, trem);
    this.tone({ type: "sawtooth", freq: 68, to: 58, start: s, dur: 2, out: lp });
    this.noise(s, 2, this.filter("bandpass", 260, 1.2, trem), true);
  }

  private heartbeat() {
    if (!this.ready) return;
    const t = this.ctx!.currentTime;
    for (const [at, vol] of [
      [0, 0.55],
      [0.2, 0.38],
    ] as const) {
      const out = this.env(t + at, 0.01, 0.03, 0.16, vol);
      this.tone({ type: "sine", freq: 62, to: 38, start: t + at, dur: 0.2, out });
    }
  }

  // ------------------------------------------------------------------ one-shots

  /**
   * The grab: one short scoop-and-jingle, identical for every amount. Anyone who can hear your speakers or see your
   * screen must not learn how many coins you took.
   */
  grab() {
    if (!this.ready) return;
    this.log("grab");
    this.jingleOf(3, this.ctx!.currentTime + 0.05);
  }

  /** A fixed little cluster of clinks, used by the grab and the win jingle. */
  private jingleOf(count: number, t: number) {
    // Fixed pitches and spacing (no randomness), so every grab sounds exactly the same.
    const pitches = [2450, 2780, 2600];
    for (let i = 0; i < count; i++) {
      const s = t + i * 0.07;
      const f = pitches[i % pitches.length];
      const out = this.env(s, 0.002, 0.01, 0.24, 0.09, true);
      this.tone({ type: "triangle", freq: f, start: s, dur: 0.26, out });
      this.tone({ type: "sine", freq: f * 1.52, start: s, dur: 0.2, out });
    }
    // The scoop: a short swish under the clinks.
    const swish = this.env(t, 0.02, 0.03, 0.1, 0.06);
    const bp = this.filter("bandpass", 1800, 1.2, swish);
    bp.frequency.setValueAtTime(900, t);
    bp.frequency.exponentialRampToValueAtTime(3000, t + 0.15);
    this.noise(t, 0.18, bp);
  }

  footsteps() {
    if (!this.ready) return;
    this.log("footsteps");
    const t = this.ctx!.currentTime;
    for (let i = 0; i < 5; i++) {
      const s = t + i * 0.19;
      const out = this.env(s, 0.005, 0.02, 0.07, 0.22 - i * 0.03);
      this.noise(s, 0.12, this.filter("lowpass", i % 2 ? 650 : 900, 1, out));
    }
  }

  pageFlip() {
    if (!this.ready) return;
    this.log("pageFlip");
    const t = this.ctx!.currentTime;
    const out = this.env(t, 0.03, 0.08, 0.18, 0.12);
    const bp = this.filter("bandpass", 1200, 1.4, out);
    bp.frequency.setValueAtTime(1200, t);
    bp.frequency.exponentialRampToValueAtTime(4200, t + 0.25);
    this.noise(t, 0.32, bp);
  }

  /** The dragon wakes: a deep rumble, then a roar. */
  roar() {
    if (!this.ready) return;
    this.log("roar");
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const rumble = this.env(t, 0.7, 0.6, 1.2, 0.5);
    const lp = this.filter("lowpass", 160, 1, rumble);
    this.tone({ type: "sawtooth", freq: 36, to: 44, start: t, dur: 2.5, out: lp });
    this.tone({ type: "sawtooth", freq: 55, start: t, dur: 2.5, out: lp });
    this.noise(t, 2.5, this.filter("lowpass", 120, 0.7, rumble), true);

    const s = t + 0.75;
    const roar = this.env(s, 0.12, 0.7, 0.9, 0.3, true);
    const shaper = ctx.createWaveShaper();
    shaper.curve = distortion(30);
    const tone = this.filter("lowpass", 1400, 0.8, roar);
    shaper.connect(tone);
    this.tone({ type: "sawtooth", freq: 170, to: 85, start: s, dur: 1.7, out: shaper });
    this.tone({ type: "sawtooth", freq: 113, to: 60, start: s, dur: 1.7, out: shaper });
    this.noise(s, 1.7, this.filter("bandpass", 700, 0.9, roar));
  }

  /** The round passed quietly. */
  sigh() {
    if (!this.ready) return;
    this.log("sigh");
    const t = this.ctx!.currentTime;
    const out = this.env(t, 0.35, 0.15, 0.9, 0.09);
    const bp = this.filter("bandpass", 1100, 2, out);
    bp.frequency.setValueAtTime(1100, t);
    bp.frequency.exponentialRampToValueAtTime(380, t + 1.3);
    this.noise(t, 1.4, bp);
  }

  jingle() {
    if (!this.ready) return;
    this.log("jingle");
    const t = this.ctx!.currentTime;
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => {
      const s = t + i * 0.1 + (i >= 4 ? 0.12 : 0);
      const out = this.env(s, 0.01, 0.06, 0.32, 0.1, true);
      this.tone({ type: "triangle", freq: f, start: s, dur: 0.4, out });
    });
    this.jingleOf(3, this.ctx!.currentTime + 0.5);
  }

  sting() {
    if (!this.ready) return;
    this.log("sting");
    const t = this.ctx!.currentTime;
    [392, 370, 349, 262].forEach((f, i) => {
      const s = t + i * 0.32;
      const last = i === 3;
      const out = this.env(s, 0.02, last ? 0.6 : 0.18, last ? 0.9 : 0.12, 0.08);
      const lp = this.filter("lowpass", 1100, 0.8, out);
      const osc = this.tone({ type: "sawtooth", freq: f, start: s, dur: last ? 1.5 : 0.32, out: lp });
      if (last) {
        const vib = this.ctx!.createOscillator();
        vib.frequency.value = 5;
        const depth = this.ctx!.createGain();
        depth.gain.value = 6;
        vib.connect(depth);
        depth.connect(osc.frequency);
        vib.start(s);
        vib.stop(s + 1.6);
      }
    });
  }
}

function noiseBuffer(ctx: AudioContext, seconds: number, brown: boolean): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * w) / 1.02;
      data[i] = last * 3.5;
    } else data[i] = w;
  }
  return buf;
}

function distortion(amount: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export const sound = new SoundEngine();
// Read-only handle for checking sound in the console (what played, muted state). Holds nothing secret.
if (typeof window !== "undefined") (window as unknown as { __hushSound: SoundEngine }).__hushSound = sound;
