import { hasInjectedWallet, shortAddress, useWallet } from "../wallet";

/** Below this the transfer fee would eat most of it. */
const DUST_WEI = 10_000_000_000_000n; // 0.00001 ETH

export function WalletButton() {
  const wallet = useWallet();

  if (!wallet.isConnected) {
    if (!hasInjectedWallet()) {
      return (
        <button className="btn btn-small" onClick={() => wallet.ensureReady("session")} disabled={wallet.isConnecting}>
          {wallet.isConnecting ? "Starting…" : "Quick play"}
        </button>
      );
    }
    return (
      <button className="btn btn-small" onClick={() => wallet.ensureReady("metamask")} disabled={wallet.isConnecting}>
        {wallet.isConnecting ? "Connecting…" : "Connect wallet"}
      </button>
    );
  }

  return (
    <div className="wallet-pill">
      <span className={`dot ${wallet.isWrongNetwork ? "dot-bad" : "dot-ok"}`} aria-hidden />
      {wallet.isSession && <span className="wallet-kind" title="Session wallet stored in this browser">Quick play</span>}
      <span className="wallet-address" title={wallet.address}>
        {shortAddress(wallet.address!)}
      </span>
      {wallet.balanceEth !== undefined && !wallet.isWrongNetwork && (
        <span className="wallet-balance">{Number(wallet.balanceEth).toFixed(4)} ETH</span>
      )}
      {wallet.isSession && wallet.balanceWei !== undefined && wallet.balanceWei > DUST_WEI && (
        <button
          className="link-button"
          onClick={() => wallet.returnSessionEth()}
          disabled={wallet.returning}
          aria-label="Return leftover ETH"
          title={wallet.funder ? `Send what is left back to ${wallet.funder}` : "Send what is left back to your MetaMask account"}
        >
          {wallet.returning ? "Returning…" : "Return leftover ETH"}
        </button>
      )}
      <button className="link-button" onClick={() => wallet.disconnect()} aria-label="Disconnect wallet">
        Disconnect
      </button>
    </div>
  );
}
