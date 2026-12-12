import { useState } from "react";
import { ContractStatus } from "./components/ContractStatus";
import { WalletBanners } from "./components/WalletBanners";
import { WalletButton } from "./components/WalletButton";
import { Landing } from "./screens/Landing";
import { useWallet } from "./wallet";

type Screen = { name: "landing" } | { name: "solo" } | { name: "friends" };

export default function App() {
  const [screen, setScreen] = useState<Screen>({ name: "landing" });
  const wallet = useWallet();

  async function go(next: Screen) {
    if (await wallet.ensureReady()) setScreen(next);
  }

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => setScreen({ name: "landing" })}>
          <img src="/sprites/sack-full.webp" alt="" width="32" height="36" />
          <span>Hush Hoard</span>
        </button>
        <WalletButton />
      </header>
      <WalletBanners />

      {screen.name === "landing" && (
        <Landing
          busy={wallet.isConnecting || wallet.isSwitching}
          onPlaySolo={() => go({ name: "solo" })}
          onPlayFriends={() => go({ name: "friends" })}
        />
      )}
      {screen.name !== "landing" && (
        <main className="placeholder">
          <h2>{screen.name === "solo" ? "Solo match" : "Lobby"}</h2>
          <p>This screen is next on the build list.</p>
          <button className="btn btn-secondary" onClick={() => setScreen({ name: "landing" })}>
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
