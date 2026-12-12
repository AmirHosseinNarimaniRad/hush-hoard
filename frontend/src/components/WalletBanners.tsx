import { useState } from "react";
import { formatEther } from "viem";
import { FAUCET_URL } from "../config";
import { SESSION_FUND_ETH } from "../session";
import { hasInjectedWallet, useWallet, walletErrorMessage } from "../wallet";

/** Wrong network, low balance, session funding and wallet errors, shown under the header. */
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
      {wallet.isLowBalance && wallet.isSession && <SessionFunding />}
      {wallet.isLowBalance && !wallet.isSession && (
        <div className="banner banner-info">
          <span>You need a little Sepolia ETH to play ({Number(wallet.balanceEth).toFixed(4)} ETH now). It is free.</span>
          <a className="btn btn-small" href={FAUCET_URL} target="_blank" rel="noreferrer">
            Get test ETH
          </a>
        </div>
      )}
      {wallet.isConnected && !wallet.isSession && !wallet.isWrongNetwork && <HelperBanner />}
      {wallet.notice && (
        <div className="banner banner-info">
          <span>{wallet.notice}</span>
          <button className="link-button" onClick={wallet.dismissNotice}>
            Dismiss
          </button>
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

function SessionFunding() {
  const wallet = useWallet();
  const [copied, setCopied] = useState(false);
  const busy = wallet.funding !== "idle";
  return (
    <div className="banner banner-info session-funding">
      <div>
        <strong>Fund your Quick play wallet once, then play without popups.</strong>
        <p>
          It is a throwaway wallet kept in this browser. Send it {SESSION_FUND_ETH} Sepolia ETH from MetaMask (one
          confirmation), or send test ETH to{" "}
          <button
            className="link-button mono"
            onClick={() => {
              void navigator.clipboard?.writeText(wallet.address!);
              setCopied(true);
            }}
            title="Copy address"
          >
            {wallet.address}
          </button>
          {copied ? " (copied)" : ""} from a faucet. Testnet only: never send real ETH here.
        </p>
      </div>
      <div className="session-funding-actions">
        {hasInjectedWallet() && (
          <button className="btn btn-small btn-primary" onClick={() => wallet.fundSession()} disabled={busy}>
            {wallet.funding === "wallet" ? "Confirm in MetaMask…" : wallet.funding === "block" ? "Arriving…" : `Fund ${SESSION_FUND_ETH} ETH`}
          </button>
        )}
        <a className="btn btn-small" href={FAUCET_URL} target="_blank" rel="noreferrer">
          Faucet
        </a>
      </div>
    </div>
  );
}

/** MetaMask mode: fund the browser's session wallet once and it records every round's proof, so only moves pop up. */
function HelperBanner() {
  const wallet = useWallet();
  const busy = wallet.funding !== "idle";
  const bal = wallet.helperBalanceWei;
  if (wallet.helperReady)
    return (
      <div className="banner banner-info helper-banner">
        <span>
          Your helper wallet records round proofs, so MetaMask only asks for your moves (
          {Number(formatEther(bal ?? 0n)).toFixed(4)} ETH left).
        </span>
        <button className="link-button" onClick={() => wallet.returnSessionEth()} disabled={wallet.returning}>
          {wallet.returning ? "Returning…" : "Return helper ETH"}
        </button>
      </div>
    );
  return (
    <div className="banner banner-info helper-banner">
      <span>
        <strong>Half the popups:</strong> fund a helper wallet in this browser once ({SESSION_FUND_ETH} test ETH, one
        confirmation). It records each round's proof, so MetaMask only asks for your moves.
      </span>
      <button className="btn btn-small btn-primary" onClick={() => wallet.fundSession()} disabled={busy}>
        {wallet.funding === "wallet" ? "Confirm in MetaMask…" : wallet.funding === "block" ? "Arriving…" : "Fund helper"}
      </button>
    </div>
  );
}
