import type { ZamaSDK } from "@zama-fhe/sdk";
import { BaseError, ContractFunctionRevertedError, parseEventLogs, type Hex, type TransactionReceipt } from "viem";
import {
  getPublicClient,
  readContract,
  simulateContract,
  waitForTransactionReceipt,
  writeContract,
} from "wagmi/actions";
import { CHAIN, DEPLOY_BLOCK, HUSH_HOARD_ADDRESS, wagmiConfig } from "../config";
import { sessionAccount, sessionWalletClient } from "../session";
import { hushHoardAbi } from "../contract/abi";

export const Phase = { Lobby: 0, Acting: 1, AwaitingRound: 2, AwaitingFinal: 3, Finished: 4 } as const;
export type PhaseValue = (typeof Phase)[keyof typeof Phase];

export const Action = { None: 0, Grab: 1, Peek: 2, Flee: 3 } as const;
export type ActionValue = (typeof Action)[keyof typeof Action];

export const MAX_ROUNDS = 8;
export const MAX_SEATS = 4;
export const ZERO_HANDLE = `0x${"0".repeat(64)}` as Hex;

export type MatchView = {
  phase: PhaseValue;
  round: number;
  seatCount: number;
  humanSeats: number;
  humansInside: number;
  toAct: number;
  solo: boolean;
  woke: boolean;
  wakeRound: number;
  clearThreshold: number;
  topBag: number;
  deadline: number;
  host: Hex;
  wokeHandle: Hex;
};

export type SeatView = {
  player: Hex;
  isGhost: boolean;
  fled: boolean;
  peekUsed: boolean;
  action: ActionValue;
  fledRound: number;
  bag: Hex;
  mood: Hex;
  grabs: Hex[];
  actions: ActionValue[];
  clearGrabs: number[];
  finalBag: number;
  escaped: boolean;
  winner: boolean;
};

export type MatchState = { id: bigint; match: MatchView; seats: SeatView[] };

const base = { address: HUSH_HOARD_ADDRESS, abi: hushHoardAbi, chainId: CHAIN.id } as const;

export async function readMatchState(id: bigint): Promise<MatchState> {
  const [m, seats] = await Promise.all([
    readContract(wagmiConfig, { ...base, functionName: "getMatch", args: [id] }),
    readContract(wagmiConfig, { ...base, functionName: "getSeats", args: [id] }),
  ]);
  return {
    id,
    match: {
      phase: m.phase as PhaseValue,
      round: m.round,
      seatCount: m.seatCount,
      humanSeats: m.humanSeats,
      humansInside: m.humansInside,
      toAct: m.toAct,
      solo: m.solo,
      woke: m.woke,
      wakeRound: m.wakeRound,
      clearThreshold: m.clearThreshold,
      topBag: m.topBag,
      deadline: Number(m.deadline),
      host: m.host,
      wokeHandle: m.wokeHandle,
    },
    seats: seats.map((s) => ({
      player: s.player,
      isGhost: s.isGhost,
      fled: s.fled,
      peekUsed: s.peekUsed,
      action: s.action as ActionValue,
      fledRound: s.fledRound,
      bag: s.bag,
      mood: s.mood,
      grabs: [...s.grabs],
      actions: s.actions.map((a) => a as ActionValue),
      clearGrabs: s.clearGrabs.map(Number),
      finalBag: s.finalBag,
      escaped: s.escaped,
      winner: s.winner,
    })),
  };
}

export async function readMatchesOf(player: Hex): Promise<bigint[]> {
  const ids = await readContract(wagmiConfig, { ...base, functionName: "matchesOf", args: [player] });
  return [...ids];
}

/** The transaction that settled a match (its MatchFinished event), for the "View transaction" link. */
export async function readSettlementTx(id: bigint): Promise<Hex | null> {
  const logs = await getPublicClient(wagmiConfig, { chainId: CHAIN.id }).getContractEvents({
    address: HUSH_HOARD_ADDRESS,
    abi: hushHoardAbi,
    eventName: "MatchFinished",
    args: { id },
    fromBlock: DEPLOY_BLOCK,
  });
  return logs[0]?.transactionHash ?? null;
}

export async function readRevealHandles(id: bigint): Promise<Hex[]> {
  return [...(await readContract(wagmiConfig, { ...base, functionName: "revealHandles", args: [id] }))];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type WriteName =
  | "createSolo"
  | "createMatch"
  | "join"
  | "start"
  | "grab"
  | "peek"
  | "flee"
  | "finalizeRound"
  | "finalizeMatch"
  | "forceResolve";

/**
 * Simulates first (so contract errors are readable before the wallet pops up), then sends and
 * waits for the receipt. `onSent` fires once the wallet has signed and the tx is broadcast.
 */
export async function sendTx(
  functionName: WriteName,
  args: readonly unknown[],
  account: Hex,
  onSent?: (hash: Hex) => void,
  /**
   * Send from the browser's funded session wallet instead of the connected wallet. Used in MetaMask mode for the
   * permissionless proof submissions (finalizeRound, finalizeMatch, forceResolve), so they need no popup.
   */
  relay = false,
): Promise<TransactionReceipt> {
  const helper = relay ? sessionAccount() : null;
  if (helper) account = helper.address;
  let hash: Hex;
  for (let attempt = 0; ; attempt++) {
    try {
      const { request } = await simulateContract(wagmiConfig, {
        ...base,
        functionName,
        args,
        account,
        // The function name is dynamic, so the generic overloads cannot be resolved statically.
      } as never);
      // The wallet estimates gas again before signing; that can also hit a lagging node.
      hash = helper
        ? await sessionWalletClient().writeContract({ ...(request as object), account: helper } as never)
        : await writeContract(wagmiConfig, request as never);
      break;
    } catch (error) {
      // The public RPC is load-balanced: right after a block, another node may still be one
      // block behind and report the previous phase. Give it a few seconds to catch up. Nothing has
      // been broadcast at this point, so retrying is safe.
      if (revertName(error) !== "WrongPhase" || attempt >= 5) throw error;
      await sleep(2500);
    }
  }
  onSent?.(hash);
  const receipt = await waitForTransactionReceipt(wagmiConfig, { hash, chainId: CHAIN.id });
  if (receipt.status !== "success") throw new Error("The transaction was reverted on-chain.");
  return receipt;
}

export function eventsOf(receipt: TransactionReceipt) {
  return parseEventLogs({ abi: hushHoardAbi, logs: receipt.logs });
}

/** Selector of `WrongPhase(uint8,uint8)`. */
const WRONG_PHASE_SELECTOR = "0x05fb5e1b";

/** Name of the contract's custom error, if this is a revert from HushHoard. */
export function revertName(error: unknown): string | undefined {
  if (error instanceof BaseError) {
    const revert = error.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName ?? revert.reason;
      if (name) return name;
    }
  }
  // Errors re-thrown by a wallet's own gas estimation can arrive undecoded, as a raw selector.
  const text =
    error instanceof Error ? `${error.message} ${(error as { details?: string }).details ?? ""}` : String(error);
  if (text.includes(WRONG_PHASE_SELECTOR)) return "WrongPhase";
  return undefined;
}

/**
 * Public decryption with retries: right after a transaction the coprocessor may still be
 * computing the ciphertext, and the relayer answers with an error until it is ready.
 */
export async function publicDecrypt(
  sdk: ZamaSDK,
  handles: Hex[],
  onRetry?: (attempt: number, error: unknown) => void,
  timeoutMs = 180_000,
) {
  const start = Date.now();
  for (let attempt = 1; ; attempt++) {
    try {
      return await sdk.decryption.decryptPublicValues(handles);
    } catch (error) {
      if (Date.now() - start > timeoutMs) throw error;
      onRetry?.(attempt, error);
      await sleep(Math.min(1500 * attempt, 6000));
    }
  }
}

export function clearOf(values: Record<string, unknown>, handle: Hex): unknown {
  const key = Object.keys(values).find((k) => k.toLowerCase() === handle.toLowerCase());
  return key === undefined ? undefined : values[key];
}
