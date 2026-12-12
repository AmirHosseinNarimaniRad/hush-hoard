import { QueryClient } from "@tanstack/react-query";
import { createConfig as createZamaConfig } from "@zama-fhe/react-sdk/wagmi";
import { sepolia as sepoliaFhe } from "@zama-fhe/sdk/chains";
import { web } from "@zama-fhe/sdk/web";
import { createConfig, http } from "wagmi";
import { sepolia } from "wagmi/chains";
import { injected } from "wagmi/connectors";

import { RPC_URL as rpcUrl } from "./network";
import { sessionProvider } from "./session";

export { CHAIN, DEPLOY_BLOCK, EXPLORER, FAUCET_URL, HUSH_HOARD_ADDRESS, RPC_URL } from "./network";

/** Connector ids, so the wallet code can pick one. */
export const METAMASK_ID = "injected";
export const SESSION_ID = "session";

export const wagmiConfig = createConfig({
  chains: [sepolia],
  connectors: [
    injected(),
    // Quick play: the in-page session wallet, exposed as an injected-style provider so the game and
    // the Zama SDK sign through it exactly as they would through MetaMask, without popups.
    injected({ target: { id: SESSION_ID, name: "Quick play", provider: sessionProvider } }),
  ],
  transports: { [sepolia.id]: http(rpcUrl) },
  // Off on purpose. With discovery on, wagmi adds a MetaMask connector that listens to MetaMask even
  // while Quick play is active; funding the session wallet grants MetaMask access, MetaMask emits
  // `accountsChanged`, and wagmi silently switches the game to MetaMask, so every move then pops up.
  // MetaMask mode uses the plain `injected()` connector above, which only listens once connected.
  multiInjectedProviderDiscovery: false,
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
