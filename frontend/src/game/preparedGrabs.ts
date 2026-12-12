import { useZamaSDK } from "@zama-fhe/react-sdk";
import type { EncryptResult } from "@zama-fhe/sdk";
import { useCallback, useRef } from "react";
import type { Hex } from "viem";
import { HUSH_HOARD_ADDRESS } from "../config";

/**
 * Speculative encryption. Producing an encrypted grab and its input proof takes ~6 s, so we start
 * it while the player is still choosing (on chip select and at the start of each turn). Each
 * prepared ciphertext is used at most once: reusing one would put the same handle on-chain twice
 * and reveal that two grabs were equal.
 */
export function usePreparedGrabs(address: Hex | undefined) {
  const sdk = useZamaSDK();
  const ready = useRef(new Map<string, Promise<EncryptResult>>());
  // Run one encryption at a time so a prepared value never slows down the one being sent.
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  const encrypt = useCallback(
    (amount: number, user: Hex) =>
      sdk.encrypt({
        values: [{ type: "euint8", value: BigInt(amount) }],
        contractAddress: HUSH_HOARD_ADDRESS,
        userAddress: user,
      }),
    [sdk],
  );

  const prepare = useCallback(
    (amount: number) => {
      if (!address) return;
      const key = `${address}:${amount}`;
      if (ready.current.has(key)) return;
      const p = chain.current.then(() => encrypt(amount, address));
      chain.current = p.catch(() => undefined);
      p.catch(() => ready.current.delete(key));
      ready.current.set(key, p);
    },
    [address, encrypt],
  );

  /** A prepared encryption for this amount if there is one (consumed), otherwise a fresh one. */
  const take = useCallback(
    async (amount: number, user: Hex): Promise<{ enc: EncryptResult; prepared: boolean }> => {
      const key = `${user}:${amount}`;
      const p = ready.current.get(key);
      if (p) {
        ready.current.delete(key);
        try {
          return { enc: await p, prepared: true };
        } catch {
          // fall through to a fresh encryption
        }
      }
      return { enc: await encrypt(amount, user), prepared: false };
    },
    [encrypt],
  );

  return { prepare, take };
}

/** Fetches the FHE public key and CRS once, in the background, so the first move does not wait. */
export function preloadFheKeys(sdk: ReturnType<typeof useZamaSDK>) {
  void sdk.relayer.fetchFheEncryptionKeyBytes().catch(() => {});
}
