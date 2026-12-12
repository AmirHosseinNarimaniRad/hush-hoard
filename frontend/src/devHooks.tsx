import { useZamaSDK } from "@zama-fhe/react-sdk";
import { useEffect } from "react";

/** Development only: exposes the SDK to the console for timing experiments. */
export function DevHooks() {
  const sdk = useZamaSDK();
  useEffect(() => {
    (window as unknown as { __sdk: unknown }).__sdk = sdk;
  }, [sdk]);
  return null;
}
