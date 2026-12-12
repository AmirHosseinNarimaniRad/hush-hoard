# Hush Hoard: submission kit

- Live game: https://amirhosseinnarimanirad.github.io/hush-hoard/
- Repository: https://github.com/AmirHosseinNarimaniRad/hush-hoard
- Contract (Sepolia): `0xA1B57EFEFD3B340E487bF6A3ae7C3bfCf3459816`,
  https://sepolia.etherscan.io/address/0xA1B57EFEFD3B340E487bF6A3ae7C3bfCf3459816

## 1. Video script (3 minutes)

Read at a relaxed pace (about 140 words a minute). **[Brackets]** are what to show; they are not read aloud.

**Before recording**

- Fund a Quick play wallet with ~0.01 Sepolia ETH so there are no popups on camera.
- Have one finished match open in a second tab (its Confession screen), in case the live match runs long.
- Zoom the browser to 110–125% so the text reads on video.

### 0:00 – 0:30 · The hook

**[Landing page, the sleeping dragon.]**

> This is Hush Hoard. A dragon is asleep on a pile of gold, and you and your friends are sneaking in to steal it. Every
> coin you take makes noise. At some point the dragon wakes up, and everyone still inside loses everything.
>
> The twist: nobody knows how much noise wakes it. Not the players, not me, not even the contract's deployer. And you
> can't see how much your friends are taking either. That's only possible because the whole game runs on encrypted
> numbers, with Zama's FHEVM.

### 0:30 – 1:45 · A live solo match on Sepolia

**[Click Quick play. The Lair appears: you on the left, the dragon, two ghost thieves on the right.]**

> I'm playing solo, against two ghost thieves that the contract plays for itself. Quick play gives me a throwaway wallet
> in the browser, so there are no wallet popups.

**[Pick 4 coins and press Grab.]**

> I'll grab four coins. My browser encrypts the four before it leaves my machine; the chain only ever sees a ciphertext.

**[The three steps light up: Sealing your move, The dragon listens, Verified.]**

> Now the contract adds my four and the ghosts' grabs to the total noise, and compares it with the dragon's secret
> threshold, all without decrypting anything. Only one bit comes out: did it wake up or not. The Zama KMS decrypts that
> bit and signs it, and the contract checks the signature.

**[Verdict: "the dragon sleeps on". Point at the bag panel.]**

> Quiet. My bag says four, and only I can read that: it's decrypted for my address alone.

**[Press Peek.]**

> I get one peek per match. It tells me the dragon's mood after this round, and only me. Nobody else learns it.

**[Peek card: Calm, Stirring or About to wake. Decide out loud.]**

> _(If Calm:)_ Calm. I'll push my luck. **[Grab 5.]** _(If Stirring or About to wake:)_ It's stirring, and the ghosts
> are still grabbing. Time to leave. **[Flee.]**

**[Continue until you flee or the dragon wakes. If it is taking long, cut to the finished match in the other tab.]**

### 1:45 – 2:30 · What is secret, and why this needs FHE

**[The Confession screen: the round-by-round table.]**

> When the match ends, the vault opens. This is the confession: the threshold, and every grab, round by round, including
> the ghosts'. Now I can see exactly who was greedy.
>
> During the game, though, the threshold and every grab were encrypted. What was public is only that someone grabbed,
> peeked or fled, and the one-bit answer each round.
>
> You can't build this with commit-reveal. The contract has to add up hidden numbers and compare them with a hidden
> limit every single round, and with commit-reveal someone would have to know that limit. With FHE, nobody does. The
> randomness is drawn on-chain, encrypted, at the start of the match.

**[Optional, 5 seconds: Play with friends → the lobby with the invite link.]**

> And it's multiplayer: create a lobby, share the link, and bluff your friends, because they can see that you grabbed,
> but never how much.

### 2:30 – 3:00 · Fairness, links, close

**[Point at the Noise row and the Threshold, then the "Settled on-chain with the KMS proof" line.]**

> Is it fair? Every round's answer came with a KMS signature that the contract checked. And at the end, anyone can add
> up this noise row and see that it crossed the threshold exactly when the dragon woke, and never before. The settlement
> itself is computed on-chain from those proven values.

**[Show the README on GitHub, then the live URL.]**

> Hush Hoard runs on Sepolia right now. The game, the code and the contract are linked below. It's a hackathon build,
> unaudited, testnet only. Try it, and see how greedy you dare to be. Thanks for watching.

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

## 3. Submission form answers

Field names vary; adapt the closest answer.

**Project name:** Hush Hoard

**One-line description (tagline):** A push-your-luck heist on Zama FHEVM: you don't know when the dragon wakes, and you
don't even know how much noise your friends are making.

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

**Links**

- Live demo: https://amirhosseinnarimanirad.github.io/hush-hoard/
- Repository: https://github.com/AmirHosseinNarimaniRad/hush-hoard
- Contract: `0xA1B57EFEFD3B340E487bF6A3ae7C3bfCf3459816` (Sepolia)
- Video: _(add the link after uploading)_
- X thread: _(add the link after posting)_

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

**What's next:** a small keeper service that records each round's proof, so players never send the second transaction
per round, spectator mode for live matches, more ghost personalities, and an audit before anything beyond testnet.

**Team:** _(your name / handle)_

**Status / disclaimer:** Hackathon build. Unaudited, Sepolia testnet only.
