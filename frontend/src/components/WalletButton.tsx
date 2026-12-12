import { useZamaSDK } from "@zama-fhe/react-sdk";
import { useDisconnect } from "wagmi";
import { hasInjectedWallet, shortAddress, useWallet } from "../wallet";

export function WalletButton() {
  const wallet = useWallet();
  const { disconnect } = useDisconnect();
  const sdk = useZamaSDK();

  if (!wallet.isConnected) {
    if (!hasInjectedWallet()) {
      return (
        <a className="btn btn-small" href="https://metamask.io/download/" target="_blank" rel="noreferrer">
          Get a wallet
        </a>
      );
    }
    return (
      <button className="btn btn-small" onClick={() => wallet.ensureReady()} disabled={wallet.isConnecting}>
        {wallet.isConnecting ? "Connecting…" : "Connect wallet"}
      </button>
    );
  }

  return (
    <div className="wallet-pill">
      <span className={`dot ${wallet.isWrongNetwork ? "dot-bad" : "dot-ok"}`} aria-hidden />
      <span className="wallet-address" title={wallet.address}>
        {shortAddress(wallet.address!)}
      </span>
      {wallet.balanceEth !== undefined && !wallet.isWrongNetwork && (
        <span className="wallet-balance">{Number(wallet.balanceEth).toFixed(3)} ETH</span>
      )}
      <button className="link-button" onClick={async () => {
          await sdk.permits.clear().catch(() => {});
          disconnect();
        }} aria-label="Disconnect wallet">
        Disconnect
      </button>
    </div>
  );
}
