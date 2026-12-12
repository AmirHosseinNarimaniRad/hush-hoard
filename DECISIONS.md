# Decisions log

Decisions made while working autonomously, newest last. Each entry: what, why, how to undo.

## 2026-12-12

1. **Secret scan before publishing.** Ran `gitleaks git --log-opts=--all` over the full history
   (10 commits, no leaks) and `gitleaks dir` over the working tree. The only working-tree hits were
   two false positives in `frontend/dist/` (minified library code), which is git-ignored and never
   committed. Also grepped history for `.env` files, 64-hex keys and 12-word mnemonics: none.
2. **Repo visibility.** The repo was already public when I checked, so no visibility change was needed.
3. **Merged `feat/contract` into `main` by fast-forward** (no merge commit; `origin/main` was an
   ancestor). `feat/contract` is also pushed and kept.
4. **GitHub Pages enabled with `build_type=workflow`** via `gh api`. Site:
   https://amirhosseinnarimanirad.github.io/hush-hoard/ — verified HTTP 200, assets under
   `/hush-hoard/`, all sprites load.
5. **The local test wallet bridge (`scripts/dev-wallet-bridge.ts`) stays uncommitted** (listed in
   `.git/info/exclude`): it exposes a signing key over localhost HTTP and is only for my own testing.
6. **Quick play = a second wagmi connector.** The session wallet is an in-page EIP-1193 provider
   (`frontend/src/session.ts`) registered as `injected({ target: { id: "session", provider } })`.
   The game and the Zama SDK sign through wagmi either way, so no game code knows which wallet is
   in use. The key is generated with viem and kept in `localStorage`; the UI says it is
   testnet-only. Reconnects silently on reload.
7. **Funding talks to MetaMask directly** (`window.ethereum`, one `eth_sendTransaction`) instead of a
   second wagmi connection, so the game never switches away from the session wallet. Default top-up
   is 0.01 ETH: a solo match is ~30M gas, so this covers one even at ~0.3 gwei (Sepolia is near
   0 gwei today). The page asks for a top-up below 0.002 ETH.
8. **"Return leftover ETH" sends to the address that funded the wallet** (remembered in
   `localStorage`), or asks MetaMask for its address if the wallet was funded from a faucet. It
   reserves 2× the current fee cap for the 21k-gas transfer, so a little dust stays behind.
9. **Disconnecting the session wallet keeps its key**, so a player can return to an unfinished
   match. Disconnecting MetaMask clears the decryption permit, as before.
10. **Landing now offers Quick play first**, then "Play solo with MetaMask", then friends. Quick play
    is the default for people without a wallet too (it can be funded from a faucet).
