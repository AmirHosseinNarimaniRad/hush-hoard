import { QueryClient } from "@tanstack/react-query";
import { createConfig as createZamaConfig } from "@zama-fhe/react-sdk/wagmi";
import { sepolia as sepoliaFhe } from "@zama-fhe/sdk/chains";
import { web } from "@zama-fhe/sdk/web";
import { getAddress } from "viem";
import { createConfig, http } from "wagmi";
import { sepolia } from "wagmi/chains";
import { injected } from "wagmi/connectors";

export const HUSH_HOARD_ADDRESS = getAddress(
  import.meta.env.VITE_HUSH_HOARD_ADDRESS || "0xA1B57EFEFD3B340E487bF6A3ae7C3bfCf3459816",
);

const rpcUrl = import.meta.env.VITE_SEPOLIA_RPC_URL || sepoliaFhe.network;

export const CHAIN = sepolia;
export const EXPLORER = "https://sepolia.etherscan.io";
export const FAUCET_URL = "https://cloud.google.com/application/web3/faucet/ethereum/sepolia";

export const wagmiConfig = createConfig({
  chains: [sepolia],
  connectors: [injected()],
  transports: { [sepolia.id]: http(rpcUrl) },
});

// The Sepolia relayer is open: no API key and no proxy needed.
export const zamaConfig = createZamaConfig({
  chains: [{ ...sepoliaFhe, network: rpcUrl }],
  wagmiConfig,
  relayers: { [sepoliaFhe.id]: web() },
  // A page load starts "disconnected" until wagmi reconnects; with the default, that wipes the
  // permit and every returning player signs again. Permits are keyed per address, and the
  // Disconnect button clears them explicitly.
  clearCredentialsOnWalletChange: false,
});

export const queryClient = new QueryClient();

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
