import { useEffect, useState } from "react";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { sprite } from "./assets";
import { preloadFheKeys } from "./game/preparedGrabs";
import { ContractStatus } from "./components/ContractStatus";
import { WalletBanners } from "./components/WalletBanners";
import { SoundToggle } from "./components/SoundToggle";
import { WalletButton } from "./components/WalletButton";
import { Landing } from "./screens/Landing";
import { FriendsHome, MatchRoom } from "./screens/Friends";
import { SoloHome, SoloMatch } from "./screens/Solo";
import { useWallet, type WalletKind } from "./wallet";

type Screen =
  | { name: "landing" }
  | { name: "solo" }
  | { name: "match"; id: bigint }
  | { name: "friends" }
  | { name: "room"; id: bigint };

/** Hash routes keep the match in the URL, so a refresh (or a shared link) lands back in it. */
function parseHash(hash: string): Screen {
  const m = hash.match(/^#\/solo\/(\d+)$/);
  if (m) return { name: "match", id: BigInt(m[1]) };
  const room = hash.match(/^#\/m\/(\d+)$/);
  if (room) return { name: "room", id: BigInt(room[1]) };
  if (hash === "#/solo") return { name: "solo" };
  if (hash === "#/friends") return { name: "friends" };
  return { name: "landing" };
}

function toHash(s: Screen): string {
  if (s.name === "match") return `#/solo/${s.id}`;
  if (s.name === "room") return `#/m/${s.id}`;
  return s.name === "landing" ? "#/" : `#/${s.name}`;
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

  const needsWallet = screen.name !== "landing";
  const ready = wallet.isConnected && !wallet.isWrongNetwork;

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => navigate({ name: "landing" })}>
          <img src={sprite("sack-full")} alt="" width="32" height="36" />
          <span>Hush Hoard</span>
        </button>
        <div className="topbar-right">
          <SoundToggle />
          <WalletButton />
        </div>
      </header>
      <WalletBanners />

      {screen.name === "landing" && (
        <Landing
          busy={wallet.isConnecting || wallet.isSwitching}
          onQuickPlay={() => go({ name: "solo" }, "session")}
          onPlaySolo={() => go({ name: "solo" }, "metamask")}
          onPlayFriends={() => go({ name: "friends" }, wallet.isConnected ? undefined : "session")}
        />
      )}
      {needsWallet && !ready && (
        <main className="placeholder">
          {screen.name === "room" ? (
            <>
              <h2>Match #{screen.id.toString()}</h2>
              <p>
                You were invited to a Hush Hoard match on Sepolia. Quick play makes a throwaway wallet in this browser
                (fund it once with a little test ETH); or use MetaMask.
              </p>
            </>
          ) : (
            <>
              <h2>Connect to keep playing</h2>
              <p>Your match lives on Sepolia. Connect a wallet to start, or the one you played with to pick it up.</p>
            </>
          )}
          {wallet.isConnected ? (
            <button className="btn btn-primary" onClick={() => wallet.ensureReady()} disabled={wallet.isSwitching}>
              Switch to Sepolia
            </button>
          ) : (
            <>
              <button
                className="btn btn-primary btn-big"
                onClick={() => wallet.ensureReady("session")}
                disabled={wallet.isConnecting}
              >
                Quick play
              </button>
              <p className="hint">One MetaMask confirmation to fund a throwaway wallet, then no popups.</p>
              <button
                className="link-button cta-alt"
                onClick={() => wallet.ensureReady("metamask")}
                disabled={wallet.isConnecting}
              >
                or use MetaMask instead
              </button>
            </>
          )}
        </main>
      )}
      {screen.name === "solo" && ready && <SoloHome onOpen={(id) => navigate({ name: "match", id })} />}
      {screen.name === "match" && ready && (
        <SoloMatch key={screen.id.toString()} id={screen.id} onPlayAgain={() => navigate({ name: "solo" })} />
      )}
      {screen.name === "friends" && ready && <FriendsHome onOpen={(id) => navigate({ name: "room", id })} />}
      {screen.name === "room" && ready && (
        <MatchRoom key={screen.id.toString()} id={screen.id} onLeave={() => navigate({ name: "friends" })} />
      )}

      <footer className="footer">
        <ContractStatus />
        <p>Unaudited, testnet only.</p>
      </footer>
    </div>
  );
}
