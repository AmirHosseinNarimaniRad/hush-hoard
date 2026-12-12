import { QueryClientProvider } from "@tanstack/react-query";
import { ZamaProvider } from "@zama-fhe/react-sdk";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { WagmiProvider } from "wagmi";
import App from "./App.tsx";
import { queryClient, wagmiConfig, zamaConfig } from "./config.ts";
import { WalletProvider } from "./wallet.ts";
import { DevHooks } from "./devHooks.tsx";
import "@fontsource/lilita-one/latin-400.css";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <ZamaProvider config={zamaConfig}>
          <WalletProvider>
            {import.meta.env.DEV && <DevHooks />}
            <App />
          </WalletProvider>
        </ZamaProvider>
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
);
