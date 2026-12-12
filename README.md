# Hush Hoard

[![Main](https://github.com/AmirHosseinNarimaniRad/hush-hoard/actions/workflows/main.yml/badge.svg)](https://github.com/AmirHosseinNarimaniRad/hush-hoard/actions/workflows/main.yml)

**A push-your-luck heist on the Zama Protocol: you don't know when the dragon wakes, and you don't even know how much
noise your friends are making.**

**This game wouldn't be possible on a fully transparent blockchain.** On a public chain anyone could read the dragon's
wake threshold and every player's grab from contract storage, so the dragon could never surprise anyone and nobody could
bluff. Hush Hoard keeps the threshold, every grab and every bag encrypted with the Zama Protocol (FHEVM), and the
contract still adds them up and checks them each round without decrypting anything.

- **Play:** https://amirhosseinnarimanirad.github.io/hush-hoard/ (Sepolia testnet, free test ETH)
- **Contract:**
  [`0xA1B57EFEFD3B340E487bF6A3ae7C3bfCf3459816`](https://sepolia.etherscan.io/address/0xA1B57EFEFD3B340E487bF6A3ae7C3bfCf3459816)
  on Sepolia ([source](contracts/HushHoard.sol),
  [verified on Blockscout](https://eth-sepolia.blockscout.com/address/0xA1B57EFEFD3B340E487bF6A3ae7C3bfCf3459816?tab=contract))
- **Demo video:** _(link added at submission)_
- **Built with:** FHEVM Solidity library 0.11, Zama relayer and KMS on Sepolia, `@zama-fhe/sdk` 3.9, React, wagmi, viem

> **Unaudited, testnet only.** This is a hackathon entry. Do not use real funds or reuse this code in production.

![Screens](design/02-screens.png)

## For judges

| Criterion              | Where to look                                                                                                  |
| ---------------------- | -------------------------------------------------------------------------------------------------------------- |
| Gameplay and UX        | [The game](#the-game); Quick play needs no wallet popups ([Wallet prompts](#wallet-prompts))                   |
| Confidentiality design | [What is public and what is secret](#what-is-public-and-what-is-secret), including why it breaks if public     |
| Fairness               | [How fairness is verified](#how-fairness-is-verified): on-chain encrypted randomness, KMS proofs, verify steps |
| Functionality          | Live on Sepolia (link above): full matches, solo and 2 to 4 players, settled on-chain with KMS proofs          |
| Demo quality           | 3-minute video (link above); script in [SUBMISSION.md](SUBMISSION.md)                                          |
| Code quality           | [Code quality](#code-quality): 29 tests, lint, formatting and coverage in CI on every push                     |

## The game

Thieves creep into the lair of a sleeping dragon. Every coin taken makes noise. The dragon has a secret wake threshold,
and when the total noise reaches it, everyone still inside loses their whole bag.

- **Solo:** you against two ghost thieves played by the contract. **Multiplayer:** 2 to 4 players.
- At the start the contract draws an encrypted threshold: `T = 8 × seats + random(0..31)` (ghosts count as seats).
- Each round (at most 8), every player still inside picks one action:

| Action   | Effect                                                                                                     |
| -------- | ---------------------------------------------------------------------------------------------------------- |
| **Grab** | Take 1 to 5 coins. Each coin adds one unit of noise.                                                       |
| **Peek** | Once per match: take nothing and learn the dragon's mood (calm, stirring, about to wake) after this round. |
| **Flee** | Leave with your bag. You are safe from now on.                                                             |

- When everyone has acted, the round resolves. If `noise ≥ T`, the dragon wakes and everyone still inside loses
  everything.
- The match ends when the dragon wakes, when no player is left inside, or after round 8 (those inside then escape).
- **The confession:** at the end, the threshold and every grab, ghosts included, are revealed round by round. The
  largest bag among those who escaped wins; ties share the win. If nobody escaped, the dragon wins.
- Ghosts grab `random(1..8)` coins each round and each round have a 1 in 8 chance of sneaking out, also in secret.
  `npm run simulate` plays 200,000 games per strategy: the best fixed strategy wins under 40%, and every greedy line
  carries real risk.

## What is public and what is secret

| Information                        | During the match            | At the end          | Who can read it early           |
| ---------------------------------- | --------------------------- | ------------------- | ------------------------------- |
| Wake threshold `T`                 | Encrypted                   | Revealed with proof | Nobody, not even the deployer   |
| How many coins a player grabbed    | Encrypted                   | Revealed with proof | Nobody                          |
| Your own bag                       | Encrypted                   | Revealed with proof | Only you (ACL + EIP-712 permit) |
| Peek result (mood)                 | Encrypted                   | Stays private       | Only the player who peeked      |
| Ghost grabs, whether a ghost left  | Encrypted                   | Revealed with proof | Nobody                          |
| Total noise                        | Encrypted                   | Recomputable        | Nobody                          |
| Which action each player chose     | Public (grab / peek / flee) | Public              | Everyone                        |
| Whether the dragon woke this round | Public, one bit, KMS-signed | Public              | Everyone                        |

**How the game breaks if this state were public:**

- **Public threshold:** everyone reads `T` from storage and grabs until one coin short of it. The dragon never wakes,
  and the push-your-luck game turns into arithmetic.
- **Public grabs:** the last player to act each round knows the exact noise and can grab right up to the limit, and
  bluffing your friends becomes impossible.
- **Public bags or peeks:** a peek would tell every player the dragon's mood, and everyone could see who is winning and
  copy them.
- **Public ghost moves:** in solo mode you could add up the exact noise after every round and always know how close the
  dragon is.

**Why this needs FHE.** The contract compares a secret running total against a secret threshold every round, without
anyone ever holding either value. Commit-reveal cannot do this: nobody can compute on committed values between rounds,
and someone would have to know the threshold. Encrypted grabs also make the multiplayer game social: you cannot see how
greedy your friends are being, only that they grabbed.

## How fairness is verified

1. **Nobody chooses the threshold.** It is drawn inside the contract with `FHE.randEuint8` when the match starts and
   stays encrypted. The deployer, validators and explorers only ever see a ciphertext handle.
2. **Moves cannot cheat.** A grab is an encrypted input with a zero-knowledge input proof, bound to the player and the
   contract. The contract clamps it to 1..5 under encryption (`FHE.min` / `FHE.max`), so even a crafted ciphertext
   cannot add 0 or 255 coins.
3. **Each round's result is proven.** The contract computes `woke = noise ≥ T` under FHE and marks only that bit as
   publicly decryptable. Anyone may fetch it from the Zama relayer and submit it with `finalizeRound`; the contract
   accepts it only if `FHE.checkSignatures` validates the KMS signatures for exactly that handle. Forged, reordered and
   replayed proofs are rejected (see `test/HushHoard.ts`, "decryption proofs").
4. **The ending is proven and settled on-chain.** When the match ends, the threshold and every recorded grab become
   publicly decryptable. `finalizeMatch` checks one KMS proof over all values in a fixed order, then the contract itself
   computes bags, escapes and winners from them.
5. **Anyone can replay it.** With the revealed values, the running noise per round must cross the threshold exactly in
   the round the dragon publicly woke, and never before. The Confession screen shows this table, and the tests assert it
   for full solo matches, including 8 quiet rounds with the largest reveal (25 values).

**Verify a match yourself (no code needed):**

1. Open the match's **Confession** screen at `https://amirhosseinnarimanirad.github.io/hush-hoard/#/m/<id>`. Anyone can
   open a finished match there, solo or multiplayer (connect with Quick play; no funds needed). The Noise row adds up
   every grab per round; check that it reaches the Threshold exactly in the round the dragon woke, or never.
2. Next to "Settled on-chain with the KMS proof", click **View transaction**. It opens the `finalizeMatch` transaction
   on Etherscan: its input carries the revealed values and the KMS proof, and its `MatchFinished` event records the
   threshold, the top bag and the winners that the contract computed.
3. During play, each round's **proof** link opens that round's `finalizeRound` transaction, whose `RoundResolved` event
   is the KMS-signed "did it wake" bit.
4. The contract's source is verified on
   [Blockscout](https://eth-sepolia.blockscout.com/address/0xA1B57EFEFD3B340E487bF6A3ae7C3bfCf3459816?tab=logs), which
   decodes every event (`MatchFinished`, `RoundResolved`, ...) with its match id. Paste either transaction hash there to
   see the decoded values.

Trust assumptions: the Zama coprocessors and threshold KMS on Sepolia (decryption needs a threshold of KMS signers), and
the FHEVM on-chain random generator for the threshold and ghosts (not a VRF).

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (React + wagmi + @zama-fhe/sdk)"]
    UI["Lair / Confession UI"]
    W["Wallet: MetaMask or Quick play session key"]
    SDK["Zama SDK: encrypt in a worker, decrypt"]
  end
  subgraph Sepolia
    C["HushHoard.sol: FHE.add / ge / select / randEuint8 / checkSignatures"]
    CP["FHEVM coprocessors"]
  end
  R["Zama relayer + KMS"]

  UI -->|"grab amount"| SDK
  SDK -->|"ciphertext + input proof"| R
  UI -->|"grab / peek / flee tx"| W --> C
  C <-->|"FHE operations on handles"| CP
  C -->|"RoundPending: woke handle is public"| UI
  UI -->|"publicDecrypt(woke)"| R
  R -->|"clear bit + KMS signatures"| UI
  UI -->|"finalizeRound(woke, proof)"| W
  UI -->|"userDecrypt(bag) with EIP-712 permit"| R
```

- **Contract** ([`contracts/HushHoard.sol`](contracts/HushHoard.sol)): match lifecycle, encrypted state, ghosts, round
  resolution, mood for peeks, the final reveal and settlement. `forceResolve` lets anyone push a round forward after the
  turn timeout (180 s) by treating idle players as fled.
- **Frontend** ([`frontend/`](frontend)): Vite + React + TypeScript, deployed to GitHub Pages by
  [`.github/workflows/pages.yml`](.github/workflows/pages.yml).
  - Shows each round's result as soon as the KMS answers (the result is proof-backed), records `finalizeRound` in the
    background and queues your next move behind it.
  - Encrypts the selected grab speculatively while you decide, and enables multi-threaded encryption on GitHub Pages
    with a COOP/COEP service worker. A move typically shows its result 12 to 25 s after the click, mostly block time.
  - **Quick play** (the default): a throwaway session wallet in your browser, funded once from MetaMask, then no popups.
    "Return leftover ETH" sends the rest back. **Play with MetaMask** works too; fund a "helper" wallet once and it
    records the round proofs, so MetaMask only asks for your moves. See [Wallet prompts](#wallet-prompts).
  - **Play with friends:** create a lobby, share the invite link (`#/m/<id>`), everyone joins, the host starts. Each
    player sees the others' public moves (grabbed, peeked, escaped) but never how much they took. A turn clock lets
    anyone move on without a player who stalls past the 3-minute deadline.
  - Recovers any match from chain state after a refresh (`#/solo/<id>` or `#/m/<id>` in the URL).

## Run it

Requirements: Node 20+.

```bash
# Contract
npm install
npm run compile
npm test                 # 29 tests on the FHEVM mock
npm run simulate         # solo balance simulation

# Frontend (uses the deployed Sepolia contract by default)
cd frontend
npm install
npm run dev              # http://localhost:5173
```

Deploy your own copy to Sepolia (use a fresh test-only wallet):

```bash
npx hardhat vars set MNEMONIC
npx hardhat vars set INFURA_API_KEY
npm run deploy:sepolia                                  # TURN_TIMEOUT=180 by default
npx hardhat test --network sepolia test/HushHoardSepolia.ts   # end-to-end on Sepolia, with latency logs
```

Then set `VITE_HUSH_HOARD_ADDRESS` in `frontend/.env.local` (see `frontend/.env.example`).

## Code quality

- **Tests:** 29 Hardhat tests on the FHEVM mock (`test/HushHoard.ts`): rules, input clamping, ACL, forged, reordered and
  replayed decryption proofs, timeouts, and full solo matches checked against every public result. Two more tests
  (`test/HushHoardSepolia.ts`) run end to end on Sepolia and skip themselves on the mock.
- **CI:** on every push to `main`, [`.github/workflows/main.yml`](.github/workflows/main.yml) runs Prettier, Solhint,
  ESLint, compile, a TypeScript check, the tests and coverage on Ubuntu, and compile, type check, tests and coverage on
  Windows. [`.github/workflows/pages.yml`](.github/workflows/pages.yml) lints, type-checks and builds the frontend
  before each deploy.
- **Decisions:** [`DECISIONS.md`](DECISIONS.md) records each engineering decision and measurement.

## Repository layout

| Path                       | What                                                                         |
| -------------------------- | ---------------------------------------------------------------------------- |
| `contracts/HushHoard.sol`  | The game contract                                                            |
| `test/HushHoard.ts`        | Mock tests: rules, clamping, ACL, forged proofs, timeouts, full solo matches |
| `test/HushHoardSepolia.ts` | Sepolia end-to-end tests                                                     |
| `scripts/simulate-solo.ts` | Strategy simulation used to balance the ghosts                               |
| `frontend/`                | The web app                                                                  |
| `design/`                  | Character sheets, screen mockups and UI kit                                  |
| `deployments/sepolia/`     | Deploy record of the live contract (address, constructor args, tx, ABI)      |
| `DECISIONS.md`             | Engineering decisions and measurements                                       |

## Measured

| Step                                                           | Time / cost                                                   |
| -------------------------------------------------------------- | ------------------------------------------------------------- |
| Public decryption of a round result (Sepolia KMS)              | about 3.5 s                                                   |
| Encrypting a grab in the browser                               | ~6 s single-threaded, ~3.5 s with threads, ~0 s when prepared |
| Click to verified round result on Sepolia                      | 12 to 25 s, mostly waiting for the block                      |
| Gas, heaviest move (the one that resolves a solo round, mock)  | ~0.87M                                                        |
| Gas, `finalizeMatch` with the largest reveal (25 values, mock) | ~0.38M                                                        |
| Gas, deploying the contract on Sepolia                         | 22.8M                                                         |

## Wallet prompts

Counted with a MetaMask stand-in that records every request that opens a MetaMask window, one solo match each,
December 2026. The Quick play row was re-measured after a fix (DECISIONS.md, 27) with a stand-in that also emits
MetaMask's events, and confirmed with a real MetaMask extension:

| Mode                         | Measured match                               | MetaMask prompts                                           | Full 8-round match |
| ---------------------------- | -------------------------------------------- | ---------------------------------------------------------- | ------------------ |
| **Quick play** (first visit) | 4 rounds: grab, grab, peek, flee; bag shown  | **2 once** (connect, fund), then **0** in the match        | 0 (+2 once)        |
| **MetaMask + funded helper** | 4 rounds: grab, grab, peek, flee; bag shown  | **7**: connect, create, bag permit, 4 moves                | 11                 |
| **MetaMask, no helper**      | 3 rounds (the dragon woke): grab, grab, peek | **10**: connect, create, permit, 3 moves, 3 proofs, result | 20                 |

Without a helper a match costs `4 + 2 × rounds` prompts, with one `3 + rounds`. The connect prompt appears only on a
site's first connection, and a network-switch prompt is added if MetaMask is not on Sepolia.

## Known limitations

- **Testnet only and unaudited.** Sepolia FHEVM and relayer; no mainnet deployment.
- **Each round needs a second transaction** (`finalizeRound`) to bring the KMS-signed result on-chain. Anyone can send
  it, and the app does it automatically; with MetaMask and no funded helper that is a second confirmation per round.
- **Quick play keeps its key in `localStorage`.** Anything that can run script on the page could read it. That is
  acceptable for a few cents of test ETH, and the app says so.
- **Waiting is real:** Sepolia blocks (12 s) plus decryption. The UI hides much of it by showing proof-backed results
  early, but a match of 8 rounds still takes several minutes.
- **Randomness** comes from the FHEVM on-chain generator, not a verifiable random function.
- **The mood is coarse on purpose** (three levels) so a peek does not reveal the threshold.
- The service worker that enables threaded encryption reloads the page once on first visit; add `?nocoi` to the URL to
  turn it off.

## Sound and art credits

- **Sound:** every effect (cave ambience, snoring, coin clinks, footsteps, page flip, heartbeat, sigh, rumble and roar,
  win jingle, caught sting) is synthesized in code with the Web Audio API in
  [`frontend/src/audio/sound.ts`](frontend/src/audio/sound.ts). No recorded samples or third-party sound packs are used.
  Audio starts only after your first click, plays quietly, and the mute button in the top bar is remembered.
- **Sound and motion never leak secrets.** Every effect during a round is driven only by public information (the round
  number, whether a round is pending, the public wake result) or your own action. Only the peek card reacts to your
  private mood, visually and on your screen only. Animations respect `prefers-reduced-motion`.
- **Art:** the sprites are cut from the project's own design sheets in `design/` by `scripts/cut-sprites.py`.
- **`coi-serviceworker`** v0.1.7 by Guido Zuidhof (MIT), vendored in `frontend/public/`.

## License

BSD-3-Clause-Clear, inherited from the Zama FHEVM Hardhat template. See [LICENSE](LICENSE).
