import { sepolia as sepoliaFhe } from "@zama-fhe/sdk/chains";
import { getAddress } from "viem";
import { sepolia } from "wagmi/chains";

export const HUSH_HOARD_ADDRESS = getAddress(
  import.meta.env.VITE_HUSH_HOARD_ADDRESS || "0xA1B57EFEFD3B340E487bF6A3ae7C3bfCf3459816",
);

export const RPC_URL: string = import.meta.env.VITE_SEPOLIA_RPC_URL || sepoliaFhe.network;

export const CHAIN = sepolia;
export const EXPLORER = "https://sepolia.etherscan.io";
export const FAUCET_URL = "https://cloud.google.com/application/web3/faucet/ethereum/sepolia";
