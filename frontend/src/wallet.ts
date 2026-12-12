import { useZamaSDK } from "@zama-fhe/react-sdk";
import { createElement, useState, type ReactNode } from "react";
import { formatEther, UserRejectedRequestError, type Hex } from "viem";
import { useAccount, useBalance, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { getAccount } from "wagmi/actions";
import { CHAIN, METAMASK_ID, SESSION_ID, wagmiConfig } from "./config";
import { SESSION_MIN_WEI, fundFromMetaMask, returnLeftover, sessionAddress, sessionFunder } from "./session";
import { WalletContext, useWalletContext } from "./walletContext";

export type WalletKind = "metamask" | "session";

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
  const { disconnectAsync } = useDisconnect();
  const sdk = useZamaSDK();
  const balance = useBalance({
    address: account.address,
    chainId: CHAIN.id,
    query: { enabled: Boolean(account.address), refetchInterval: 15_000 },
  });
  // In MetaMask mode, the browser's session wallet can act as a "helper" that records proofs without popups.
  const helperAddress =
    account.status === "connected" && account.connector?.id !== SESSION_ID ? sessionAddress() : null;
  const helperBalance = useBalance({
    address: helperAddress ?? undefined,
    chainId: CHAIN.id,
    query: { enabled: Boolean(helperAddress), refetchInterval: 30_000 },
  });
  const [funding, setFunding] = useState<"idle" | "wallet" | "block">("idle");
  const [returning, setReturning] = useState(false);
  const [sessionError, setSessionError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isConnected = account.status === "connected";
  const isSession = isConnected && account.connector?.id === SESSION_ID;
  const isWrongNetwork = isConnected && !isSession && account.chainId !== CHAIN.id;
  const threshold = isSession ? SESSION_MIN_WEI : LOW_BALANCE_WEI;
  const isLowBalance = isConnected && !isWrongNetwork && balance.data !== undefined && balance.data.value < threshold;

  function connectorFor(kind: WalletKind) {
    const id = kind === "session" ? SESSION_ID : METAMASK_ID;
    const connector = connectors.find((c) => c.id === id);
    if (!connector) throw new Error("No wallet connector configured");
    return connector;
  }

  /** Connects, then asks to switch to Sepolia. Rejecting the switch still leaves the wallet connected. */
  async function connect(kind: WalletKind = "metamask") {
    resetConnect();
    resetSwitch();
    setSessionError(null);
    const result = await connectAsync({ connector: connectorFor(kind) });
    if (result.chainId !== CHAIN.id) await switchChainAsync({ chainId: CHAIN.id });
  }

  async function switchToSepolia() {
    resetSwitch();
    await switchChainAsync({ chainId: CHAIN.id });
  }

  /**
   * Connects the requested kind of wallet (or keeps the current one when no kind is given) and
   * switches network as needed. Returns true when ready to send transactions.
   */
  async function ensureReady(kind?: WalletKind): Promise<boolean> {
    try {
      const current: WalletKind | undefined = isConnected ? (isSession ? "session" : "metamask") : undefined;
      if (isConnected && kind && kind !== current) {
        await disconnectAsync();
        await connect(kind);
      } else if (!isConnected) await connect(kind ?? "metamask");
      else if (isWrongNetwork) await switchToSepolia();
      return true;
    } catch {
      return false; // the error is exposed through connectError / switchError
    }
  }

  /** One MetaMask transaction that tops up the session wallet. */
  async function fundSession() {
    setSessionError(null);
    setNotice(null);
    setFunding("wallet");
    const wasSession = getAccount(wagmiConfig).connector?.id === SESSION_ID;
    try {
      await fundFromMetaMask(undefined, () => setFunding("block"));
      // Funding talks to MetaMask; make sure the game is still signing with the session wallet.
      if (wasSession && getAccount(wagmiConfig).connector?.id !== SESSION_ID) {
        await disconnectAsync();
        await connect("session");
      }
      await Promise.all([balance.refetch(), helperBalance.refetch()]);
    } catch (e) {
      setSessionError(e);
    } finally {
      setFunding("idle");
    }
  }

  async function returnSessionEth() {
    setSessionError(null);
    setNotice(null);
    setReturning(true);
    try {
      const r = await returnLeftover();
      setNotice(`Returned ${Number(formatEther(r.value)).toFixed(5)} ETH to ${shortAddress(r.to)}.`);
      await Promise.all([balance.refetch(), helperBalance.refetch()]);
    } catch (e) {
      setSessionError(e);
    } finally {
      setReturning(false);
    }
  }

  async function disconnect() {
    // MetaMask permits are cleared on purpose; the session wallet keeps its key (and permit) so the
    // player can come back to an unfinished match.
    if (!isSession) await sdk.permits.clear().catch(() => {});
    await disconnectAsync();
  }

  return {
    address: account.address as Hex | undefined,
    isConnected,
    isSession,
    isConnecting: isConnecting || account.status === "reconnecting",
    isWrongNetwork,
    isSwitching,
    isLowBalance,
    balanceWei: balance.data?.value,
    balanceEth: balance.data ? formatEther(balance.data.value) : undefined,
    error: connectError ?? switchError ?? sessionError ?? null,
    notice,
    funding,
    returning,
    funder: sessionFunder(),
    /** MetaMask mode: a funded session wallet in this browser records round and match proofs. */
    helperReady: !!helperAddress && (helperBalance.data?.value ?? 0n) >= SESSION_MIN_WEI,
    helperBalanceWei: helperAddress ? helperBalance.data?.value : undefined,
    connect,
    switchToSepolia,
    ensureReady,
    fundSession,
    returnSessionEth,
    disconnect,
    dismissNotice: () => setNotice(null),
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
