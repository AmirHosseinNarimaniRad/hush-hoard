import { FAUCET_URL } from "../config";
import { useWallet, walletErrorMessage } from "../wallet";

/** Wrong network, low balance and wallet errors, shown under the header. */
export function WalletBanners() {
  const wallet = useWallet();

  return (
    <div className="banners" aria-live="polite">
      {wallet.isWrongNetwork && (
        <div className="banner banner-warn" role="alert">
          <span>Hush Hoard runs on the Sepolia test network. Your wallet is on another network.</span>
          <button className="btn btn-small" onClick={() => wallet.switchToSepolia().catch(() => {})} disabled={wallet.isSwitching}>
            {wallet.isSwitching ? "Switching…" : "Switch to Sepolia"}
          </button>
        </div>
      )}
      {wallet.isLowBalance && (
        <div className="banner banner-info">
          <span>You need a little Sepolia ETH to play ({Number(wallet.balanceEth).toFixed(4)} ETH now). It is free.</span>
          <a className="btn btn-small" href={FAUCET_URL} target="_blank" rel="noreferrer">
            Get test ETH
          </a>
        </div>
      )}
      {wallet.error && (
        <div className="banner banner-error" role="alert">
          <span>{walletErrorMessage(wallet.error)}</span>
        </div>
      )}
    </div>
  );
}
