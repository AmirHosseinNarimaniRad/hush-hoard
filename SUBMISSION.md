# Hush Hoard: submission kit

- Live game: https://amirhosseinnarimanirad.github.io/hush-hoard/
- Repository: https://github.com/AmirHosseinNarimaniRad/hush-hoard
- Contract (Sepolia): `0xA1B57EFEFD3B340E487bF6A3ae7C3bfCf3459816`,
  https://sepolia.etherscan.io/address/0xA1B57EFEFD3B340E487bF6A3ae7C3bfCf3459816

## 1. Video script (under 3 minutes)

About 400 spoken words: 2:50 at a relaxed 140 words a minute. The form allows **3 minutes maximum**, and it must be a
real-person pitch (no AI-generated video or voice). Upload to YouTube or Loom. **[Brackets]** are what to show; they are
not read aloud.

**Before recording**

- Fund a Quick play wallet with ~0.01 Sepolia ETH so there are no popups on camera.
- Have one finished match open in a second tab (its Confession screen), in case the live match runs long.
- Zoom the browser to 110–125% so the text reads on video.

### 0:00 – 0:25 · The hook (gameplay, confidentiality)

**[Landing page, the sleeping dragon.]**

> This is Hush Hoard. A dragon sleeps on a pile of gold, and you and your friends sneak in to steal it. Every coin you
> take makes noise. When it gets too loud, the dragon wakes, and everyone still inside loses everything.
>
> The twist: nobody knows how much noise wakes it. Not the players, not me, not even the contract's deployer. And you
> can't see how much your friends take. On a transparent blockchain anyone could read all of that, and the game would be
> over. Zama's FHEVM keeps it encrypted.

### 0:25 – 1:30 · A live solo match on Sepolia (functionality, UX)

**[Click Quick play. The Lair: you on the left, the dragon, two ghost thieves on the right.]**

> I'm playing solo against two ghost thieves that the contract plays itself. Quick play gives me a throwaway wallet in
> the browser, so there are no wallet popups.

**[Pick 4 coins and press Grab.]**

> I grab four coins. My browser encrypts the four before it leaves my machine; the chain only sees a ciphertext.

**[The three steps light up: Sealing your move, The dragon listens, Verified.]**

> The contract adds my grab and the ghosts' to the noise and compares it with the secret threshold, without decrypting
> anything. Only one bit comes out: did the dragon wake? The Zama KMS decrypts that bit and signs it, and the contract
> checks the signature.

**[Verdict: "the dragon sleeps on". Point at the bag panel.]**

> Quiet. My bag says four, and only my address can decrypt it.

**[Press Peek. The peek card shows Calm, Stirring or About to wake.]**

> One peek per match tells me the dragon's mood, and only me. _(If Calm:)_ Calm. I'll push my luck. **[Grab 5.]**
> _(Otherwise:)_ It's stirring. Time to leave. **[Flee.]**

**[Continue until you flee or the dragon wakes. If it is taking long, cut to the finished match in the other tab.]**

### 1:30 – 2:15 · What stays secret, and why it needs FHE (confidentiality)

**[The Confession screen: the round-by-round table.]**

> When the match ends, the vault opens. The confession reveals the threshold and every grab, round by round, ghosts
> included. Now I can see who was greedy.
>
> During the game all of that was encrypted. Only the actions and one bit per round were public. Commit-reveal can't do
> this: the contract adds hidden numbers and compares them with a hidden limit every round, and someone would have to
> know that limit. With FHE, nobody does. The threshold itself is random, drawn on-chain and encrypted.

**[5 seconds: Play with friends → the lobby with the invite link.]**

> And it's multiplayer: share a link and bluff your friends. They see that you grabbed, never how much.

### 2:15 – 2:50 · Fairness and code (fairness, code quality)

**[Point at the Noise row and the Threshold. Click "View transaction" → the settlement transaction on Etherscan, its
event log.]**

> Is it fair? Every round's answer carried a KMS signature the contract verified. Anyone can add up this noise row and
> check that it crossed the threshold exactly when the dragon woke. This link opens the settlement on Etherscan,
> computed on-chain from the proven values.

**[The GitHub README, then the green CI badge.]**

> The code is open: 29 tests, including forged and replayed proofs, run in CI on every push.

### 2:50 – 3:00 · Close

**[The live URL.]**

> Hush Hoard is live on Sepolia now. Unaudited, testnet only. Try it, and see how greedy you dare to be.

## 2. X thread

Each post is under 280 characters. Attach a short gameplay clip (Grab → steps → verdict) to post 1, and a screenshot of
the Confession table to post 4.

**1/6**

> A dragon sleeps on a pile of gold. Every coin you steal makes noise.
>
> Nobody knows how much noise wakes it. You can't even see how much your friends are taking.
>
> Meet Hush Hoard, a push-your-luck heist built on @zama_fhe FHEVM 🐉🪙 🧵

**2/6**

> How it works: • Each round: Grab 1–5 coins, Peek once at the dragon's mood, or Flee • Noise adds up; when it reaches a
> secret threshold the dragon wakes and everyone inside loses their bag • Biggest bag among those who escaped wins
>
> Solo vs 2 ghost thieves, or 2–4 friends.

**3/6**

> What's secret, even from the deployer: • the wake threshold (random, drawn encrypted on-chain) • how much each player
> grabbed • your bag (only you can decrypt it) • your peek
>
> What's public: that you grabbed, peeked or fled, and one bit per round: did it wake?

**4/6**

> Why FHE? The contract adds hidden grabs and compares the total to a hidden limit every round.
>
> Commit-reveal can't compute on hidden values, and someone would have to hold the limit. Here nobody does.
>
> At the end, the confession reveals every grab round by round.

**5/6**

> Fair by construction: • every round's yes/no comes with a KMS signature the contract verifies • grabs are clamped to
> 1–5 under encryption • the final reveal is one proof over the threshold + all grabs; settlement runs on-chain
>
> Anyone can replay the noise and check it.

**6/6**

> Play it now on Sepolia (Quick play = no wallet popups): https://amirhosseinnarimanirad.github.io/hush-hoard/
>
> Code: https://github.com/AmirHosseinNarimaniRad/hush-hoard
>
> Built for the Zama Developer Program, Season 5. Unaudited, testnet only.

## 3. Submission form

The form (forms.zama.org, built on Tally) could not be opened from the network this kit was prepared on: the TLS
connection to its host failed. The field list below comes from Zama's previous form on the same system (Mainnet Season
2, archived April 2026). It has the 6 pages described for this form. Check the live form for any extra field; answers
for likely extras are below the table.

**Before you start:** each email address can submit **once**, and a response cannot be edited. Use the same email and
wallet as your Zama Guild account. Do not put "Zama" in the project name ("Hush Hoard" is fine).

| Page | Field                                            | Required | Limit    | Answer                                                         |
| ---- | ------------------------------------------------ | -------- | -------- | -------------------------------------------------------------- |
| 1    | Welcome, rewards, deadline (text only)           | –        | –        | –                                                              |
| 2    | Challenge description (text only)                | –        | –        | –                                                              |
| 3    | Submission guidelines (text only)                | –        | –        | –                                                              |
| 4    | Email                                            | yes      | email    | **Only you**                                                   |
| 4    | Telegram                                         | no       | –        | **Only you** (optional)                                        |
| 4    | GitHub profile                                   | yes      | URL      | https://github.com/AmirHosseinNarimaniRad                      |
| 4    | X profile                                        | no       | URL      | **Only you**                                                   |
| 4    | LinkedIn                                         | no       | URL      | **Only you** (optional)                                        |
| 4    | Add team members                                 | no       | –        | **Only you** (leave empty if solo)                             |
| 5    | Project name                                     | yes      | –        | Hush Hoard                                                     |
| 5    | Description                                      | yes      | 140 char | See "Description (139 characters)" below                       |
| 5    | Link to GitHub                                   | yes      | URL      | https://github.com/AmirHosseinNarimaniRad/hush-hoard           |
| 5    | Video pitch (YouTube or Loom, 3 min max)         | yes      | URL      | **Only you**: the uploaded video                               |
| 5    | Appear on the leaderboard if you win? (dropdown) | yes      | 2 opts   | **Only you**: "Yes, with my GitHub and X profile" or anonymous |
| 5    | Receive developer emails from Zama (checkbox)    | no       | –        | **Only you**                                                   |
| 5    | Captcha                                          | yes      | –        | **Only you**                                                   |
| 6    | Thank-you page (after submitting)                | –        | –        | –                                                              |

**Description (139 characters, paste as is):**

A push-your-luck heist on Zama FHEVM: you don't know when the dragon wakes, and you don't even know how much noise your
friends are making.

### Answers for fields the live form may add

**Live demo / website:** https://amirhosseinnarimanirad.github.io/hush-hoard/

**Contract address (Sepolia):** 0xA1B57EFEFD3B340E487bF6A3ae7C3bfCf3459816

**X post introducing the project:** **Only you**: the link to post 1 of the thread in section 2.

**Short description (~50 words):** Thieves sneak into a sleeping dragon's lair. Each coin grabbed makes noise; when the
total reaches a secret, encrypted threshold, the dragon wakes and everyone still inside loses their bag. Grabs, bags,
peeks and the threshold stay encrypted on-chain. At the end, a proof-backed "confession" reveals every grab, round by
round. Solo or 2–4 players, live on Sepolia.

**Long description:**

Hush Hoard is a push-your-luck game where hidden information is the whole game, and FHE is what makes it possible.

When a match starts, the contract draws the dragon's wake threshold with `FHE.randEuint8`, so no one ever knows it, not
even the deployer. Each round, every player still inside picks Grab (1–5 coins, encrypted in the browser with an input
proof), Peek (once per match: a private reading of the dragon's mood) or Flee. The contract adds the encrypted grabs to
an encrypted noise total and computes `noise ≥ threshold` under FHE. Only that one bit is made publicly decryptable;
anyone can fetch it from the Zama relayer with a KMS signature and submit it, and the contract verifies the signature
before advancing. Bags are decryptable only by their owner. When the match ends, the threshold and every grab are
revealed with a single KMS proof, and the contract settles bags, escapes and winners on-chain. The end screen, the
"confession", replays every round so players see who was greedy, and anyone can check that the noise crossed the
threshold exactly when the dragon woke.

Solo mode pits you against two ghost thieves whose grabs and exits are also encrypted and random (balanced with a
200,000-game simulation). Multiplayer supports 2–4 players with a lobby and invite link: everyone sees that you grabbed,
never how much, so bluffing matters.

The frontend shows each round's proof-backed result as soon as the KMS answers, records it on-chain in the background
and queues your next move, encrypts your chosen grab while you are still deciding, and offers a Quick play session
wallet so a whole match needs no wallet popups.

**How does it use Zama / FHEVM?**

- Encrypted state: threshold, per-round grabs, running noise, bags and peek results (`euint8`, `ebool`).
- `FHE.randEuint8` for the threshold and the ghost thieves; no one knows the random values.
- Encrypted inputs with ZK input proofs for grabs; clamped to 1–5 with `FHE.min`/`FHE.max` so crafted ciphertexts cannot
  cheat.
- `FHE.add`, `FHE.ge`, `FHE.select` and `FHE.sub` for the noise total, the wake check, the mood and ghost behaviour.
- ACL: `FHE.allow` so only a bag's owner can user-decrypt it (EIP-712 permit in the app); `FHE.makePubliclyDecryptable`
  for exactly the wake bit each round and the end-of-match reveal.
- Public decryption via the relayer, verified on-chain with `FHE.checkSignatures`; tests reject forged, reordered and
  replayed proofs.
- Frontend: `@zama-fhe/sdk` / `@zama-fhe/react-sdk` for encryption (in a web worker, multi-threaded via COOP/COEP), user
  decryption and public decryption.

**Tech stack:** Solidity 0.8.27, FHEVM Solidity library 0.11, Hardhat (FHEVM mock tests), Sepolia, Zama relayer and KMS,
React 19, Vite, TypeScript, wagmi, viem, `@zama-fhe/sdk` 3.9, GitHub Pages.

**What makes it different?** Three things: secret greed (you can't see what others took, so talk and bluffing matter), a
shared dragon (one player's greed can cost everyone), and the confession (the end screen exposes who was greedy, backed
by a KMS proof).

**Challenges:** Making a game feel responsive when each round needs a block plus a decryption. The app shows the
proof-backed result as soon as the KMS answers, records it in the background, queues the next move, and encrypts the
selected grab ahead of time; a Quick play session wallet removes wallet popups. Balancing the ghosts took a Monte Carlo
simulation: with weaker ghosts, one fixed strategy won 93% of games.

**Testing:** 29 Hardhat tests on the FHEVM mock: rules, input clamping, ACL, forged/reordered/replayed proofs, timeouts,
full solo matches checked against every public result, and 8 quiet rounds with the largest reveal. Plus an end-to-end
Sepolia test and matches played on the live site.

**What's next:** a shared keeper service that records each round's proof for every player (today a funded helper wallet
in the browser does it), spectator mode for live matches, more ghost personalities, and an audit before anything beyond
testnet.

**Team:** **Only you**: your name or handle.

**Status / disclaimer:** Hackathon build. Unaudited, Sepolia testnet only.
