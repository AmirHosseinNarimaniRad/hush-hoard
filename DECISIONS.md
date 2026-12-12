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
