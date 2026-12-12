import { useReadContract } from "wagmi";
import { CHAIN, EXPLORER, HUSH_HOARD_ADDRESS } from "../config";
import { hushHoardAbi } from "../contract/abi";
import { shortAddress } from "../wallet";

/** Footer line proving the page reads the deployed contract on Sepolia. */
export function ContractStatus() {
  const { data: matchCount, isError, isLoading } = useReadContract({
    address: HUSH_HOARD_ADDRESS,
    abi: hushHoardAbi,
    functionName: "matchCount",
    chainId: CHAIN.id,
    query: { refetchInterval: 60_000 },
  });

  return (
    <p className="contract-status">
      Contract{" "}
      <a href={`${EXPLORER}/address/${HUSH_HOARD_ADDRESS}`} target="_blank" rel="noreferrer">
        {shortAddress(HUSH_HOARD_ADDRESS)}
      </a>{" "}
      on Sepolia ·{" "}
      {isLoading ? "connecting…" : isError ? "cannot reach Sepolia right now" : `${matchCount} matches so far`}
    </p>
  );
}
