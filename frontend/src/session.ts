/**
 * Quick play: a throwaway "session wallet" kept in this browser, funded once from MetaMask.
 *
 * The key is generated locally and stored in localStorage. It never leaves the page, but anything
 * that can run script on this origin could read it, so it is for Sepolia test ETH only.
 */
import {
  createPublicClient,
  createWalletClient,
  http,
  numberToHex,
  parseEther,
  type EIP1193Provider,
  type Hex,
  type TypedDataDefinition,
} from "viem";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { CHAIN, RPC_URL } from "./network";

const KEY_STORAGE = "hush-hoard.session-key.v1";
const FUNDER_STORAGE = "hush-hoard.session-funder.v1";

/** One solo match uses about 30M gas; this covers it even if Sepolia gas rises well above today's. */
export const SESSION_FUND_ETH = "0.01";
/** Below this, the session wallet asks for a top-up before starting a match. */
export const SESSION_MIN_WEI = parseEther("0.002");

export const sessionPublicClient = createPublicClient({ chain: sepolia, transport: http(RPC_URL) });

function readKey(): Hex | null {
  try {
    const k = localStorage.getItem(KEY_STORAGE);
    return k && /^0x[0-9a-fA-F]{64}$/.test(k) ? (k as Hex) : null;
  } catch {
    return null;
  }
}

function account(create: boolean): PrivateKeyAccount | null {
  let key = readKey();
  if (!key && create) {
    key = generatePrivateKey();
    localStorage.setItem(KEY_STORAGE, key);
  }
  return key ? privateKeyToAccount(key) : null;
}

/** The session key's account, if one exists in this browser. */
export function sessionAccount(): PrivateKeyAccount | null {
  return account(false);
}

/** A wallet client that signs locally with the session key. */
export function sessionWalletClient() {
  const acct = account(false);
  if (!acct) throw new Error("No session wallet in this browser.");
  return createWalletClient({ account: acct, chain: sepolia, transport: http(RPC_URL) });
}

export function sessionAddress(): Hex | null {
  return account(false)?.address ?? null;
}

export function sessionFunder(): Hex | null {
  const f = localStorage.getItem(FUNDER_STORAGE);
  return f && /^0x[0-9a-fA-F]{40}$/.test(f) ? (f as Hex) : null;
}

type Listener = (...args: unknown[]) => void;

/** EIP-1193 provider that signs locally with the session key and reads through the public RPC. */
function createSessionProvider(): EIP1193Provider {
  const listeners = new Map<string, Set<Listener>>();
  const emit = (event: string, ...args: unknown[]) => listeners.get(event)?.forEach((l) => l(...args));
  let connected = false;

  const request = async ({ method, params }: { method: string; params?: unknown }): Promise<unknown> => {
    const p = (params ?? []) as unknown[];
    switch (method) {
      case "eth_requestAccounts": {
        const acct = account(true)!;
        connected = true;
        emit("connect", { chainId: numberToHex(CHAIN.id) });
        return [acct.address];
      }
      case "eth_accounts": {
        const acct = account(false);
        return acct ? [acct.address] : [];
      }
      case "eth_chainId":
        return numberToHex(CHAIN.id);
      case "net_version":
        return String(CHAIN.id);
      case "wallet_switchEthereumChain":
      case "wallet_addEthereumChain":
        return null;
      case "wallet_requestPermissions":
      case "wallet_getPermissions":
        return [{ parentCapability: "eth_accounts" }];
      case "wallet_revokePermissions":
        connected = false;
        return null;
      case "eth_sendTransaction": {
        const acct = account(false);
        if (!acct) throw Object.assign(new Error("Session wallet not created"), { code: 4100 });
        const tx = p[0] as { to?: Hex; data?: Hex; value?: Hex; gas?: Hex };
        const wallet = createWalletClient({ account: acct, chain: sepolia, transport: http(RPC_URL) });
        return wallet.sendTransaction({
          to: tx.to,
          data: tx.data,
          value: tx.value ? BigInt(tx.value) : undefined,
          gas: tx.gas ? BigInt(tx.gas) : undefined,
        });
      }
      case "eth_signTypedData_v4": {
        const acct = account(false);
        if (!acct) throw Object.assign(new Error("Session wallet not created"), { code: 4100 });
        const typed = JSON.parse(p[1] as string) as TypedDataDefinition & { types: Record<string, unknown> };
        const { EIP712Domain: _domain, ...types } = typed.types;
        void _domain;
        return acct.signTypedData({ ...typed, types } as TypedDataDefinition);
      }
      case "personal_sign": {
        const acct = account(false);
        if (!acct) throw Object.assign(new Error("Session wallet not created"), { code: 4100 });
        return acct.signMessage({ message: { raw: p[0] as Hex } });
      }
      default:
        return sessionPublicClient.request({ method, params } as never);
    }
  };

  return {
    request,
    on: (event: string, listener: Listener) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(listener);
    },
    removeListener: (event: string, listener: Listener) => listeners.get(event)?.delete(listener),
    get isConnected() {
      return connected;
    },
  } as unknown as EIP1193Provider;
}

export const sessionProvider = createSessionProvider();

type Injected = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };

function metamask(): Injected {
  const eth = (window as unknown as { ethereum?: Injected }).ethereum;
  if (!eth) throw new Error("No browser wallet found. Install MetaMask, or send Sepolia ETH to the address shown.");
  return eth;
}

/**
 * One MetaMask transaction: send test ETH to the session wallet. Talks to MetaMask directly, so
 * the game itself stays connected to the session wallet.
 */
export async function fundFromMetaMask(amountEth = SESSION_FUND_ETH, onSent?: (hash: Hex) => void): Promise<void> {
  // In MetaMask mode the session wallet is a "helper" that may not exist yet: create it here.
  const to = account(true)!.address;
  const eth = metamask();
  const [from] = (await eth.request({ method: "eth_requestAccounts" })) as Hex[];
  const chainId = (await eth.request({ method: "eth_chainId" })) as string;
  if (Number(chainId) !== CHAIN.id) {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: numberToHex(CHAIN.id) }] });
  }
  const hash = (await eth.request({
    method: "eth_sendTransaction",
    params: [{ from, to, value: numberToHex(parseEther(amountEth)) }],
  })) as Hex;
  localStorage.setItem(FUNDER_STORAGE, from);
  onSent?.(hash);
  await sessionPublicClient.waitForTransactionReceipt({ hash });
}

/** Sends everything except the transfer fee back to the funding MetaMask account. */
export async function returnLeftover(): Promise<{ hash: Hex; to: Hex; value: bigint }> {
  const acct = account(false);
  if (!acct) throw new Error("No session wallet in this browser.");
  let to = sessionFunder();
  if (!to) {
    const [addr] = (await metamask().request({ method: "eth_requestAccounts" })) as Hex[];
    to = addr;
  }
  const balance = await sessionPublicClient.getBalance({ address: acct.address });
  const fees = await sessionPublicClient.estimateFeesPerGas();
  // Pay a generous fee cap so the transfer is not stuck; unused fee stays as tiny dust.
  const maxFeePerGas = fees.maxFeePerGas * 2n + 1n;
  const maxPriorityFeePerGas = fees.maxPriorityFeePerGas < maxFeePerGas ? fees.maxPriorityFeePerGas : maxFeePerGas;
  const value = balance - 21_000n * maxFeePerGas;
  if (value <= 0n) throw new Error("Nothing left to return.");
  const wallet = createWalletClient({ account: acct, chain: sepolia, transport: http(RPC_URL) });
  const hash = await wallet.sendTransaction({ to, value, gas: 21_000n, maxFeePerGas, maxPriorityFeePerGas });
  await sessionPublicClient.waitForTransactionReceipt({ hash });
  return { hash, to, value };
}
