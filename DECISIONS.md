# Decisions log

Decisions made while working autonomously, newest last. Each entry: what, why, how to undo.

## 2026-12-12

1. **Secret scan before publishing.** Ran `gitleaks git --log-opts=--all` over the full history (10 commits, no leaks)
   and `gitleaks dir` over the working tree. The only working-tree hits were two false positives in `frontend/dist/`
   (minified library code), which is git-ignored and never committed. Also grepped history for `.env` files, 64-hex keys
   and 12-word mnemonics: none.
2. **Repo visibility.** The repo was already public when I checked, so no visibility change was needed.
3. **Merged `feat/contract` into `main` by fast-forward** (no merge commit; `origin/main` was an ancestor).
   `feat/contract` is also pushed and kept.
4. **GitHub Pages enabled with `build_type=workflow`** via `gh api`. Site:
   https://amirhosseinnarimanirad.github.io/hush-hoard/ — verified HTTP 200, assets under `/hush-hoard/`, all sprites
   load.
5. **The local test wallet bridge (`scripts/dev-wallet-bridge.ts`) stays uncommitted** (listed in `.git/info/exclude`):
   it exposes a signing key over localhost HTTP and is only for my own testing.
6. **Quick play = a second wagmi connector.** The session wallet is an in-page EIP-1193 provider
   (`frontend/src/session.ts`) registered as `injected({ target: { id: "session", provider } })`. The game and the Zama
   SDK sign through wagmi either way, so no game code knows which wallet is in use. The key is generated with viem and
   kept in `localStorage`; the UI says it is testnet-only. Reconnects silently on reload.
7. **Funding talks to MetaMask directly** (`window.ethereum`, one `eth_sendTransaction`) instead of a second wagmi
   connection, so the game never switches away from the session wallet. Default top-up is 0.01 ETH: a solo match is ~30M
   gas, so this covers one even at ~0.3 gwei (Sepolia is near 0 gwei today). The page asks for a top-up below 0.002 ETH.
8. **"Return leftover ETH" sends to the address that funded the wallet** (remembered in `localStorage`), or asks
   MetaMask for its address if the wallet was funded from a faucet. It reserves 2× the current fee cap for the 21k-gas
   transfer, so a little dust stays behind.
9. **Disconnecting the session wallet keeps its key**, so a player can return to an unfinished match. Disconnecting
   MetaMask clears the decryption permit, as before.
10. **Landing now offers Quick play first**, then "Play solo with MetaMask", then friends. Quick play is the default for
    people without a wallet too (it can be funded from a faucet).
11. **Preloading.** The SDK has no "preload" call, but `sdk.relayer.fetchFheEncryptionKeyBytes()` fetches and caches the
    public key and CRS (1.7 s); the app calls it in the background on load. Measured: the first encryption took 8.1 s
    and later ones 6.3 s, so preloading alone only saves the first move ~3.5 s.
12. **Speculative encryption** (`frontend/src/game/preparedGrabs.ts`). Encryption runs in a worker (0 ms main-thread
    stall measured), so the Lair encrypts the selected chip amount while the player is still deciding. Each prepared
    ciphertext is used at most once (reusing one would put an identical handle on-chain and reveal that two grabs were
    equal). Measured on the live site: "Encrypting your grab" went from ~10 s to 0.0 s.
13. **coi-serviceworker kept.** With COOP/COEP the SDK uses threads: 6.3 s → 3.5 s per encryption (12-core Mac). GitHub
    Pages cannot send headers, so `frontend/public/coi-serviceworker.js` (v0.1.7, MIT, vendored) adds them; it reloads
    the page once on first visit. Verified live: `crossOriginIsolated === true`, all images, RPC reads, the relayer and
    the Quick play wallet work. MetaMask injects through its extension content script and signs in its own window, so
    COOP/COEP do not affect it; **not verified with a real MetaMask** (no extension in my browser). Escape hatch: add
    `?nocoi` to the URL to unregister the worker.
14. **Lagging RPC nodes.** The public Sepolia RPC is load-balanced; right after a block one node can be a block behind.
    Seen twice: a queued move's simulation, and once the wallet's own gas estimation, reverted with `WrongPhase`.
    `sendTx` now retries simulate+send (never after broadcast) for up to ~12 s, and also recognises the raw selector
    `0x05fb5e1b`.

15. **"8 quiet rounds" mock test searches for a quiet history** instead of changing the contract. Ghosts are random, so
    the test snapshots before each round and replays a round (after mining blocks, which changes the mock's seed) when
    it would wake the dragon, restarting the match if a round has no quiet outcome. After a rollback it mines past the
    old head, because the mock coprocessor reads events from its last processed block. It exercises the largest reveal
    (25 values); `finalizeMatch` costs ~383k gas on the mock. Stable over 5 consecutive full-suite runs.

16. **Source verification is left to the owner.** Etherscan needs an API key (`npx hardhat vars set ETHERSCAN_API_KEY`,
    then `npx hardhat verify --network sepolia 0xA1B57EFEFD3B340E487bF6A3ae7C3bfCf3459816 180`). Sourcify answers 403
    from this network, and a Blockscout submission was accepted but never completed. Sourcify is enabled in
    `hardhat.config.ts` so the same command also tries it. The README links the source in the repo meanwhile.
17. **README numbers are measured, not estimated:** gas figures come from the mock test logs and the Sepolia deployment
    receipt; timings from the live site.
18. **Multiplayer reuses the solo engine** (`useSoloGame` became `useMatchGame`). Added: a "the others decide" step
    after your move; any tab that sees a round pending decrypts it; the player whose move closed the round records the
    proof, and Quick play tabs record it after 12 s if nobody has; a turn clock with "Move on without them"
    (`forceResolve`) after the 3-minute deadline. Lobby at `#/friends`, rooms at `#/m/<id>` (the invite link). The host
    may start alone. Seats get a fixed thief colour. Multiplayer polls every 3 s, also in background tabs. Verified with
    a 2-player match on Sepolia (#9: Quick play host + MetaMask stand-in guest; grab, flee, peek, early end, confession
    on both sides). The turn clock and `forceResolve` path were not exercised in the browser (they are covered by the
    contract tests).
19. **The coi service worker also registers on localhost now**, and it blocks page `fetch`es to the local wallet bridge
    used for testing. Local tests with the bridge use `?nocoi`. Real MetaMask is unaffected (it talks to its extension,
    not over `fetch`).
20. **Sound is synthesized, not sampled.** Web Audio API only (`frontend/src/audio/sound.ts`): no downloads and no
    licences to track, so no Kenney packs were needed. The audio context starts on the first click or key press; master
    volume is 0.32; the mute state is stored in `localStorage` (`hush-hoard.muted.v1`), and muting also stops the loops.
    Loops are reference-counted, so only the Lair runs the ambience and snore.
21. **What drives each effect** (all public, or your own action): the grab sound and the flying coins are the same for
    every amount (one fixed scoop-and-jingle with fixed pitches, always 3 coins flying), so neither someone hearing your
    speakers nor someone watching your screen can count your grab (this replaced "one clink per coin"); page flip /
    footsteps = your move; heartbeat, half-open eye and dimming = the round is publicly pending ("the dragon listens"),
    with heartbeat tempo from the round number; Zzz and snore stop, roar, shake and red flash = the public wake result;
    sigh = a public quiet result; jingle + confetti or sting = the end-of-match reveal. The peek card animates by your
    private mood, visually only: no mood sound, since a sound could be overheard. The eye half-opens only while
    listening, not while your move is being sealed. Still visible to an onlooker: your own bag total, once you choose to
    show it.
22. **Reduced motion:** flying coins, confetti and the shake are skipped; Zzz are static; the wake flash is a static red
    tint for 1.4 s; dimming has no transition.
23. **Quick play is the default path.** Landing: a big "Quick play" button, "Play with friends" (which also uses Quick
    play when no wallet is connected), and MetaMask demoted to a small "or play with MetaMask instead" link. Same on the
    connect screen of a match or invite link.
24. **Helper wallet in MetaMask mode.** `finalizeRound`, `finalizeMatch` and `forceResolve` are permissionless, so in
    MetaMask mode a funded session wallet in this browser (the "helper", funded once from MetaMask through the same
    funding flow) sends them; MetaMask then only asks for the moves. `sendTx(..., relay)` simulates and signs with the
    session key; without a funded helper (below 0.002 ETH) it falls back to MetaMask. With a helper, proofs recovered
    after a refresh are also recorded without a click. "Return helper ETH" sends the rest back to the funder.
25. **Queued moves are released by an effect too.** Found while measuring prompts: a move clicked while the screen still
    showed the previous round (its proof already recorded, poll not yet refreshed) was queued with nothing left to send
    it. An effect now sends a queued move whenever the chain is open for moves and no proof is in flight.
26. **Prompt counts were measured on the deployed bundle served from localhost.** Chrome blocks the https Pages site
    from calling the local MetaMask stand-in on 127.0.0.1, so the identical build (same `index-3gOx_922.js` hash as the
    live site) was served with `vite preview` and every MetaMask request was counted. Results are in the README's
    "Wallet prompts" section. Not measured with a real MetaMask extension.
27. **Wallet discovery (EIP-6963) is off.** It made wagmi add a MetaMask connector that listened to MetaMask while Quick
    play was active. Funding the session wallet gave MetaMask access to the site, MetaMask announced the account, and
    wagmi switched the game to MetaMask: every move after funding popped up. MetaMask mode only ever used the plain
    `injected()` connector, so nothing is lost. Funding also re-selects the session wallet if anything switched it. The
    earlier prompt counts missed this because the MetaMask stand-in sent no events; the stand-in now does.
28. **Final audit fixes (AUDIT.md).** README states up front why the game needs encryption and how it breaks if public,
    lists player verification steps, a judges' map and CI; the Confession screen finds the settlement transaction
    on-chain (`MatchFinished` event) when this browser did not send it, so every finished match links to its proof; the
    contract source is verified on Blockscout; the deploy record is committed; template leftovers (package name,
    `accounts` task) are gone; the video script fits 3 minutes.
