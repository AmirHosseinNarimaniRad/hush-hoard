# Hush Hoard frontend

Vite, React, TypeScript, wagmi, viem and the Zama SDK (`@zama-fhe/sdk`, `@zama-fhe/react-sdk`), on Sepolia.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build
npm run abi        # refresh src/contract/abi.ts after `npx hardhat compile` in the repo root
```

Configuration (optional, see `.env.example`): `VITE_HUSH_HOARD_ADDRESS`, `VITE_SEPOLIA_RPC_URL`.
The Sepolia relayer needs no API key.

Sprites in `public/sprites/` are cut from `../design/` by `../scripts/cut-sprites.py`.
