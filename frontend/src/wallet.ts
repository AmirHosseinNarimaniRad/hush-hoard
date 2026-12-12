import { createElement, type ReactNode } from "react";
import { formatEther, UserRejectedRequestError } from "viem";
import { useAccount, useBalance, useConnect, useSwitchChain } from "wagmi";
import { WalletContext, useWalletContext } from "./walletContext";
import { CHAIN } from "./config";

/** Below this balance a player probably cannot afford a few moves. */
const LOW_BALANCE_WEI = 1_000_000_000_000_000n; // 0.001 ETH

export function hasInjectedWallet(): boolean {
  return typeof window !== "undefined" && "ethereum" in window && Boolean((window as { ethereum?: unknown }).ethereum);
}

/** Maps wallet and RPC errors to a short sentence for players. */
export function walletErrorMessage(error: unknown): string {
  const err = error as { name?: string; code?: number; shortMessage?: string; message?: string; cause?: unknown };
  if (
    error instanceof UserRejectedRequestError ||
    err?.name === "UserRejectedRequestError" ||
    err?.code === 4001 ||
    (err?.cause as { code?: number } | undefined)?.code === 4001
  ) {
    return "You rejected the request in your wallet.";
  }
  if (err?.name === "ConnectorNotFoundError" || err?.name === "ProviderNotFoundError") {
    return "No browser wallet found. Install MetaMask or another Ethereum wallet.";
  }
  if (err?.code === -32002) return "Your wallet already has a pending request. Open it to continue.";
  return err?.shortMessage ?? err?.message ?? "Something went wrong with your wallet.";
}

function useWalletState() {
  const account = useAccount();
  const { connectAsync, connectors, isPending: isConnecting, error: connectError, reset: resetConnect } = useConnect();
  const { switchChainAsync, isPending: isSwitching, error: switchError, reset: resetSwitch } = useSwitchChain();
  const balance = useBalance({
    address: account.address,
    chainId: CHAIN.id,
    query: { enabled: Boolean(account.address), refetchInterval: 30_000 },
  });

  const isConnected = account.status === "connected";
  const isWrongNetwork = isConnected && account.chainId !== CHAIN.id;
  const isLowBalance = isConnected && !isWrongNetwork && balance.data !== undefined && balance.data.value < LOW_BALANCE_WEI;

  /** Connects, then asks to switch to Sepolia. Rejecting the switch still leaves the wallet connected. */
  async function connect() {
    resetConnect();
    resetSwitch();
    const connector = connectors[0];
    if (!connector) throw new Error("No wallet connector configured");
    const result = await connectAsync({ connector });
    if (result.chainId !== CHAIN.id) await switchChainAsync({ chainId: CHAIN.id });
  }

  async function switchToSepolia() {
    resetSwitch();
    await switchChainAsync({ chainId: CHAIN.id });
  }

  /** Connects and switches network as needed. Returns true when ready to send transactions. */
  async function ensureReady(): Promise<boolean> {
    try {
      if (!isConnected) await connect();
      else if (isWrongNetwork) await switchToSepolia();
      return true;
    } catch {
      return false; // the error is exposed through connectError / switchError
    }
  }

  return {
    address: account.address,
    isConnected,
    isConnecting: isConnecting || account.status === "reconnecting",
    isWrongNetwork,
    isSwitching,
    isLowBalance,
    balanceEth: balance.data ? formatEther(balance.data.value) : undefined,
    error: connectError ?? switchError ?? null,
    connect,
    switchToSepolia,
    ensureReady,
  };
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export type WalletState = ReturnType<typeof useWalletState>;

/** One shared wallet state, so errors from any button reach the banners. */
export function WalletProvider({ children }: { children: ReactNode }) {
  const state = useWalletState();
  return createElement(WalletContext.Provider, { value: state }, children);
}

export const useWallet = useWalletContext;
