import { useQuery } from "@tanstack/react-query";
import { useGrantPermit, useHasPermit, useZamaSDK } from "@zama-fhe/react-sdk";
import type { ReactNode } from "react";
import type { Hex } from "viem";
import { HUSH_HOARD_ADDRESS } from "../config";
import { ZERO_HANDLE, clearOf } from "../game/chain";
import { walletErrorMessage } from "../wallet";

const CONTRACTS = [HUSH_HOARD_ADDRESS];

/** Gate: asks for the one decryption signature only when the player clicks. */
function usePermit() {
  const has = useHasPermit({ contractAddresses: CONTRACTS });
  const grant = useGrantPermit();
  return {
    hasPermit: has.data === true,
    checking: has.isLoading,
    granting: grant.isPending,
    error: grant.error,
    grant: () => grant.mutate(CONTRACTS, { onSettled: () => has.refetch() }),
  };
}

type Props = {
  handle: Hex | undefined;
  /** Rendered with the decrypted value. */
  children: (value: number) => ReactNode;
  lockedLabel: string;
};

/** Decrypts a handle the player is allowed to read, after the permit exists. */
export function PrivateValue({ handle, children, lockedLabel }: Props) {
  const permit = usePermit();
  if (!handle || handle === ZERO_HANDLE) return null;
  if (!permit.hasPermit) {
    return (
      <span className="private-locked">
        <button className="btn btn-small btn-secondary" onClick={permit.grant} disabled={permit.granting || permit.checking}>
          {permit.granting ? "Sign in your wallet…" : lockedLabel}
        </button>
        {permit.error && <span className="private-error">{walletErrorMessage(permit.error)}</span>}
      </span>
    );
  }
  return <Decrypted handle={handle}>{children}</Decrypted>;
}

function Decrypted({ handle, children }: { handle: Hex; children: (value: number) => ReactNode }) {
  const sdk = useZamaSDK();
  // Handles are immutable per value, so a decrypted handle never needs refetching.
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["user-decrypt", handle],
    queryFn: async () => {
      const values = await sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: HUSH_HOARD_ADDRESS }]);
      const v = clearOf(values, handle);
      if (v === undefined) throw new Error("The relayer returned no value for this handle.");
      return Number(v as bigint);
    },
    staleTime: Infinity,
    retry: 2,
  });
  if (isLoading) return <span className="private-loading">Decrypting…</span>;
  if (error || data === undefined)
    return (
      <span className="private-error">
        Could not decrypt.{" "}
        <button className="link-button" onClick={() => refetch()}>
          Retry
        </button>
      </span>
    );
  return <>{children(data)}</>;
}
