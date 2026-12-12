import { useEffect, useState } from "react";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { sprite } from "./assets";
import { preloadFheKeys } from "./game/preparedGrabs";
import { ContractStatus } from "./components/ContractStatus";
import { WalletBanners } from "./components/WalletBanners";
import { WalletButton } from "./components/WalletButton";
import { Landing } from "./screens/Landing";
import { SoloHome, SoloMatch } from "./screens/Solo";
import { useWallet, type WalletKind } from "./wallet";

type Screen = { name: "landing" } | { name: "solo" } | { name: "match"; id: bigint } | { name: "friends" };

/** Hash routes keep the match in the URL, so a refresh (or a shared link) lands back in it. */
function parseHash(hash: string): Screen {
  const m = hash.match(/^#\/solo\/(\d+)$/);
  if (m) return { name: "match", id: BigInt(m[1]) };
  if (hash === "#/solo") return { name: "solo" };
  if (hash === "#/friends") return { name: "friends" };
  return { name: "landing" };
}

function toHash(s: Screen): string {
  return s.name === "match" ? `#/solo/${s.id}` : s.name === "landing" ? "#/" : `#/${s.name}`;
}

export default function App() {
  const [screen, setScreen] = useState<Screen>(() => parseHash(window.location.hash));
  const wallet = useWallet();
  const sdk = useZamaSDK();
  useEffect(() => preloadFheKeys(sdk), [sdk]);

  useEffect(() => {
    const onHash = () => setScreen(parseHash(window.location.hash));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  function navigate(next: Screen) {
    window.location.hash = toHash(next);
    setScreen(next);
  }

  async function go(next: Screen, kind?: WalletKind) {
    if (await wallet.ensureReady(kind)) navigate(next);
  }

  const needsWallet = screen.name === "solo" || screen.name === "match";
  const ready = wallet.isConnected && !wallet.isWrongNetwork;

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => navigate({ name: "landing" })}>
          <img src={sprite("sack-full")} alt="" width="32" height="36" />
          <span>Hush Hoard</span>
        </button>
        <WalletButton />
      </header>
      <WalletBanners />

      {screen.name === "landing" && (
        <Landing
          busy={wallet.isConnecting || wallet.isSwitching}
          onQuickPlay={() => go({ name: "solo" }, "session")}
          onPlaySolo={() => go({ name: "solo" }, "metamask")}
          onPlayFriends={() => go({ name: "friends" })}
        />
      )}
      {needsWallet && !ready && (
        <main className="placeholder">
          <h2>Connect to keep playing</h2>
          <p>Your match lives on Sepolia. Connect the wallet you played with to pick it up.</p>
          {wallet.isConnected ? (
            <button className="btn btn-primary" onClick={() => wallet.ensureReady()} disabled={wallet.isSwitching}>
              Switch to Sepolia
            </button>
          ) : (
            <div className="cta">
              <button className="btn btn-primary" onClick={() => wallet.ensureReady("session")} disabled={wallet.isConnecting}>
                Quick play wallet
              </button>
              <button className="btn btn-secondary" onClick={() => wallet.ensureReady("metamask")} disabled={wallet.isConnecting}>
                MetaMask
              </button>
            </div>
          )}
        </main>
      )}
      {screen.name === "solo" && ready && <SoloHome onOpen={(id) => navigate({ name: "match", id })} />}
      {screen.name === "match" && ready && (
        <SoloMatch key={screen.id.toString()} id={screen.id} onPlayAgain={() => navigate({ name: "solo" })} />
      )}
      {screen.name === "friends" && (
        <main className="placeholder">
          <h2>Lobby</h2>
          <p>Matches with friends are coming next. Solo mode is ready.</p>
          <button className="btn btn-secondary" onClick={() => navigate({ name: "landing" })}>
            Back
          </button>
        </main>
      )}

      <footer className="footer">
        <ContractStatus />
        <p>Unaudited, testnet only.</p>
      </footer>
    </div>
  );
}
