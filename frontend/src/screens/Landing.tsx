import { sprite } from "../assets";
type Props = {
  onQuickPlay: () => void;
  onPlaySolo: () => void;
  onPlayFriends: () => void;
  busy: boolean;
};

const STEPS = [
  {
    sprite: "icon-grab",
    title: "Grab",
    text: "Take 1 to 5 coins. Every coin makes noise. Nobody can see how many you took.",
  },
  {
    sprite: "icon-peek",
    title: "Peek",
    text: "Once per match, take nothing and learn how close the dragon is to waking.",
  },
  {
    sprite: "icon-flee",
    title: "Flee",
    text: "Leave with your bag. If the dragon wakes, everyone still inside loses it all.",
  },
] as const;

export function Landing({ onQuickPlay, onPlaySolo, onPlayFriends, busy }: Props) {
  return (
    <main className="landing">
      <section className="hero">
        <div className="hero-backdrop" aria-hidden />
        <p className="eyebrow">A confidential heist on the Zama Protocol</p>
        <h1 className="logo" aria-label="Hush Hoard">
          <img className="logo-coin" src={sprite("coin")} alt="" />
          <span className="logo-sign">
            <span className="logo-hush">Hush</span>
            <span className="logo-hoard">Hoard</span>
          </span>
          <img className="logo-coin" src={sprite("coin")} alt="" />
        </h1>
        <p className="tagline">
          You don't know when the dragon wakes.
          <br />
          You don't even know how much noise your friends are making.
        </p>

        <div className="hero-scene" aria-hidden>
          <img className="hero-thief hero-thief-left" src={sprite("thief-orange")} alt="" />
          <img className="hero-dragon" src={sprite("dragon-asleep")} alt="" />
          <img className="hero-thief hero-thief-right" src={sprite("thief-purple")} alt="" />
        </div>

        <div className="cta">
          <button className="btn btn-primary btn-big" onClick={onQuickPlay} disabled={busy}>
            Quick play
          </button>
          <button className="btn btn-secondary" onClick={onPlayFriends} disabled={busy}>
            Play with friends
          </button>
        </div>
        <p className="cta-note">
          Free on the Sepolia test network. <strong>Quick play</strong> makes a throwaway wallet in this browser: one
          MetaMask confirmation to fund it with a little test ETH, then no popups for the whole match.
        </p>
        <button className="link-button cta-alt" onClick={onPlaySolo} disabled={busy}>
          or play with MetaMask instead (a popup for every move)
        </button>
      </section>

      <section className="rules" aria-labelledby="rules-title">
        <h2 id="rules-title">How to play</h2>
        <ol className="steps">
          {STEPS.map((step, i) => (
            <li key={step.title} className="step">
              <img className="step-sprite" src={sprite(step.sprite)} alt="" />
              <div>
                <h3>
                  <span className="step-number">{i + 1}</span> {step.title}
                </h3>
                <p>{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="secret-note">
          <img src={sprite("icon-lock")} alt="" width="32" height="40" />
          The dragon's wake threshold and every grab are encrypted on-chain with fully homomorphic encryption. The
          contract compares them every round, yet nobody can read them, not even the deployer. At the end, everything is
          revealed with a proof.
        </p>
      </section>
    </main>
  );
}
