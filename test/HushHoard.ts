import { FhevmType } from "@fhevm/hardhat-plugin";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { mine, takeSnapshot, time } from "@nomicfoundation/hardhat-network-helpers";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { HushHoard } from "../types";
import {
  Action,
  Phase,
  decryptFinal,
  expectKmsRejection,
  decryptRound,
  deployHushHoard,
  finalizeMatch,
  grab,
  lastMatchId,
  resolveRound,
  startMatch,
} from "./helpers";

describe("HushHoard", function () {
  let alice: HardhatEthersSigner;
  let bob: HardhatEthersSigner;
  let carol: HardhatEthersSigner;
  let dave: HardhatEthersSigner;
  let eve: HardhatEthersSigner;
  let contract: HushHoard;
  let address: string;

  before(async function () {
    [, alice, bob, carol, dave, eve] = await ethers.getSigners();
  });

  beforeEach(async function () {
    if (!fhevm.isMock) {
      console.warn("This suite runs on the FHEVM mock only. Use test/HushHoardSepolia.ts on Sepolia.");
      this.skip();
    }
    ({ contract, address } = await deployHushHoard(60));
  });

  async function bagOf(id: bigint, seat: number, owner: HardhatEthersSigner): Promise<bigint> {
    const s = await contract.getSeat(id, seat);
    return fhevm.userDecryptEuint(FhevmType.euint8, s.bag, address, owner);
  }

  describe("lobby", function () {
    it("creates, joins and starts a multiplayer match", async function () {
      await contract.connect(alice).createMatch();
      const id = await lastMatchId(contract);
      await expect(contract.connect(bob).join(id)).to.emit(contract, "PlayerJoined").withArgs(id, 1, bob.address);
      await expect(contract.connect(bob).join(id)).to.be.revertedWithCustomError(contract, "AlreadySeated");
      await expect(contract.connect(bob).start(id)).to.be.revertedWithCustomError(contract, "NotHost");
      await expect(contract.connect(alice).start(id)).to.emit(contract, "MatchStarted");

      const m = await contract.getMatch(id);
      expect(m.phase).to.eq(Phase.Acting);
      expect(m.round).to.eq(1);
      expect(m.humanSeats).to.eq(2);
      expect(m.toAct).to.eq(2);
      expect(await contract.seatOf(id, bob.address)).to.eq(1);
      expect(await contract.seatOf(id, carol.address)).to.eq(-1);
      expect(await contract.matchesOf(bob.address)).to.deep.eq([id]);
      await expect(contract.connect(carol).join(id)).to.be.revertedWithCustomError(contract, "WrongPhase");
    });

    it("caps a match at four seats", async function () {
      await contract.connect(alice).createMatch();
      const id = await lastMatchId(contract);
      for (const p of [bob, carol, dave]) await contract.connect(p).join(id);
      await expect(contract.connect(eve).join(id)).to.be.revertedWithCustomError(contract, "MatchFull");
    });

    it("solo mode seats one human and two ghosts and starts at once", async function () {
      await contract.connect(alice).createSolo();
      const id = await lastMatchId(contract);
      const m = await contract.getMatch(id);
      expect(m.phase).to.eq(Phase.Acting);
      expect(m.solo).to.eq(true);
      expect(m.seatCount).to.eq(3);
      expect(m.humanSeats).to.eq(1);
      const seats = await contract.getSeats(id);
      expect(seats[1].isGhost).to.eq(true);
      expect(seats[2].player).to.eq(ethers.ZeroAddress);
    });

    it("rejects unknown matches and actions from outsiders", async function () {
      await expect(contract.getMatch(1)).to.be.revertedWithCustomError(contract, "UnknownMatch");
      const id = await startMatch(contract, [alice]);
      await expect(contract.connect(bob).peek(id)).to.be.revertedWithCustomError(contract, "NotSeated");
    });
  });

  describe("input clamping", function () {
    it("clamps 0 to 1, 6 to 5 and 255 to 5", async function () {
      const id = await startMatch(contract, [alice, bob, carol]);
      await grab(contract, alice, id, 0);
      await grab(contract, bob, id, 6);
      await grab(contract, carol, id, 255);

      expect(await bagOf(id, 0, alice)).to.eq(1n);
      expect(await bagOf(id, 1, bob)).to.eq(5n);
      expect(await bagOf(id, 2, carol)).to.eq(5n);
    });

    it("keeps in-range values unchanged and accumulates the bag", async function () {
      const id = await startMatch(contract, [alice]);
      await grab(contract, alice, id, 3);
      expect(await bagOf(id, 0, alice)).to.eq(3n);
      expect(await resolveRound(contract, id)).to.eq(false); // 3 < minimum threshold 8
      await grab(contract, alice, id, 2);
      expect(await bagOf(id, 0, alice)).to.eq(5n);
    });
  });

  describe("threshold", function () {
    it("stays within 8 * seats + [0, 31] for 1 to 4 seats", async function () {
      this.timeout(300_000);
      const all = [alice, bob, carol, dave];
      for (let seats = 1; seats <= 4; seats++) {
        const seen: number[] = [];
        for (let i = 0; i < 4; i++) {
          const players = all.slice(0, seats);
          const id = await startMatch(contract, players);
          for (const p of players) await contract.connect(p).flee(id);
          expect(await resolveRound(contract, id)).to.eq(false); // no noise at all
          await finalizeMatch(contract, id);
          const t = Number((await contract.getMatch(id)).clearThreshold);
          expect(t).to.be.gte(8 * seats);
          expect(t).to.be.lte(8 * seats + 31);
          seen.push(t);
        }
        console.log(`      ${seats} seat(s): thresholds ${seen.join(", ")}`);
      }
    });

    it("counts ghosts as seats in solo mode (24..55)", async function () {
      await contract.connect(alice).createSolo();
      const id = await lastMatchId(contract);
      await contract.connect(alice).flee(id);
      await resolveRound(contract, id);
      await finalizeMatch(contract, id);
      const t = Number((await contract.getMatch(id)).clearThreshold);
      expect(t).to.be.gte(24);
      expect(t).to.be.lte(55);
    });
  });

  describe("rounds, waking and winners", function () {
    it("a quiet round does not wake the dragon and moves to the next round", async function () {
      const id = await startMatch(contract, [alice, bob]);
      await grab(contract, alice, id, 1);
      await expect(grab(contract, alice, id, 1)).to.be.revertedWithCustomError(contract, "AlreadyActed");
      const tx = grab(contract, bob, id, 1);
      await expect(tx).to.emit(contract, "RoundPending");
      expect((await contract.getMatch(id)).phase).to.eq(Phase.AwaitingRound);
      await expect(grab(contract, alice, id, 1)).to.be.revertedWithCustomError(contract, "WrongPhase");

      const { woke, proof } = await decryptRound(contract, id);
      expect(woke).to.eq(false); // 2 < 16
      await expect(contract.connect(eve).finalizeRound(id, woke, proof))
        .to.emit(contract, "RoundResolved")
        .withArgs(id, 1, false)
        .and.to.emit(contract, "RoundStarted");
      const m = await contract.getMatch(id);
      expect(m.phase).to.eq(Phase.Acting);
      expect(m.round).to.eq(2);
      expect(m.toAct).to.eq(2);
      const seats = await contract.getSeats(id);
      expect(seats[0].action).to.eq(Action.None);
      expect(seats[0].actions[0]).to.eq(Action.Grab);
    });

    it("the larger bag among escapees wins", async function () {
      const id = await startMatch(contract, [alice, bob]);
      await grab(contract, alice, id, 3);
      await grab(contract, bob, id, 1);
      await resolveRound(contract, id); // 4 < 16
      await contract.connect(alice).flee(id);
      await contract.connect(bob).flee(id);
      await resolveRound(contract, id);
      await expect(contract.finalizeMatch(id, ...(await finalArgs(id))))
        .to.emit(contract, "MatchFinished")
        .withArgs(id, false, anyThreshold(2), 3, 0b01);

      const seats = await contract.getSeats(id);
      expect(seats[0].finalBag).to.eq(3);
      expect(seats[1].finalBag).to.eq(1);
      expect(seats[0].winner).to.eq(true);
      expect(seats[1].winner).to.eq(false);
      expect(seats[0].clearGrabs[0]).to.eq(3);
      expect(seats[0].fledRound).to.eq(2);
    });

    it("ties share the win", async function () {
      const id = await startMatch(contract, [alice, bob]);
      await grab(contract, alice, id, 2);
      await grab(contract, bob, id, 2);
      await resolveRound(contract, id);
      await contract.connect(alice).flee(id);
      await contract.connect(bob).flee(id);
      await resolveRound(contract, id);
      await finalizeMatch(contract, id);
      expect(await contract.winnerMask(id)).to.eq(0b11);
      expect((await contract.getMatch(id)).topBag).to.eq(2);
    });

    it("waking the dragon empties every bag still inside; the one who fled wins", async function () {
      this.timeout(120_000);
      // Four seats: threshold is 32..63. Round 1 makes 20 noise (no wake possible).
      const id = await startMatch(contract, [alice, bob, carol, dave]);
      for (const p of [alice, bob, carol, dave]) await grab(contract, p, id, 5);
      expect(await resolveRound(contract, id)).to.eq(false);

      // Dave flees with 5. The others keep grabbing 5 each until the dragon wakes (by round 4).
      await contract.connect(dave).flee(id);
      let woke = false;
      let rounds = 1;
      while (!woke) {
        for (const p of [alice, bob, carol]) await grab(contract, p, id, 5);
        woke = await resolveRound(contract, id);
        rounds++;
        if (!woke) expect(rounds).to.be.lt(4); // 20 + 3 * 15 = 65 >= 63, the maximum threshold
      }

      const m = await contract.getMatch(id);
      expect(m.woke).to.eq(true);
      expect(m.wakeRound).to.eq(rounds);
      expect(m.phase).to.eq(Phase.AwaitingFinal);
      await finalizeMatch(contract, id);

      const seats = await contract.getSeats(id);
      for (let i = 0; i < 3; i++) {
        expect(seats[i].escaped).to.eq(false);
        expect(seats[i].winner).to.eq(false);
        expect(seats[i].finalBag).to.eq(5 * rounds);
      }
      expect(seats[3].escaped).to.eq(true);
      expect(seats[3].winner).to.eq(true);
      expect(seats[3].finalBag).to.eq(5);

      // Fairness: the revealed threshold matches every public wake result.
      const t = Number((await contract.getMatch(id)).clearThreshold);
      expect(20 + 15 * (rounds - 2)).to.be.lt(t); // previous round stayed quiet
      expect(20 + 15 * (rounds - 1)).to.be.gte(t); // waking round reached the threshold
    });

    it("the dragon wins when nobody escapes", async function () {
      const id = await startMatch(contract, [alice]);
      let woke = false;
      let rounds = 0;
      while (!woke && rounds < 8) {
        await grab(contract, alice, id, 5);
        woke = await resolveRound(contract, id);
        rounds++;
      }
      expect(woke).to.eq(true); // 8 rounds x 5 = 40 >= max threshold 39
      await finalizeMatch(contract, id);
      expect((await contract.getMatch(id)).topBag).to.eq(0);
      expect(await contract.winnerMask(id)).to.eq(0);
    });

    it("an empty-handed escape does not win", async function () {
      const id = await startMatch(contract, [alice]);
      await contract.connect(alice).flee(id);
      await resolveRound(contract, id);
      await finalizeMatch(contract, id);
      const seats = await contract.getSeats(id);
      expect(seats[0].escaped).to.eq(true);
      expect(seats[0].winner).to.eq(false);
    });

    it("everyone still inside escapes after round 8", async function () {
      this.timeout(120_000);
      // Two seats: threshold >= 16. Total noise is 15, so the dragon never wakes.
      const id = await startMatch(contract, [alice, bob]);
      for (let r = 1; r <= 8; r++) {
        await grab(contract, alice, id, 1);
        if (r === 8) await contract.connect(bob).peek(id);
        else await grab(contract, bob, id, 1);
        expect(await resolveRound(contract, id)).to.eq(false);
      }
      expect((await contract.getMatch(id)).phase).to.eq(Phase.AwaitingFinal);
      await finalizeMatch(contract, id);
      const seats = await contract.getSeats(id);
      expect(seats[0].escaped && seats[1].escaped).to.eq(true);
      expect(seats[0].finalBag).to.eq(8);
      expect(seats[1].finalBag).to.eq(7);
      expect(await contract.winnerMask(id)).to.eq(0b01);
    });
  });

  describe("peek and decryption rights", function () {
    it("peek is usable once and only its owner can read the mood", async function () {
      const id = await startMatch(contract, [alice, bob]);
      await contract.connect(alice).peek(id);
      await grab(contract, bob, id, 1);
      await resolveRound(contract, id); // 1 < 16

      const seat = await contract.getSeat(id, 0);
      const mood = await fhevm.userDecryptEuint(FhevmType.euint8, seat.mood, address, alice);
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, seat.mood, address, bob)).to.be.rejected;

      await expect(contract.connect(alice).peek(id)).to.be.revertedWithCustomError(contract, "PeekAlreadyUsed");

      // Check the mood against the threshold revealed at the end. Noise was 1.
      await contract.connect(alice).flee(id);
      await contract.connect(bob).flee(id);
      await resolveRound(contract, id);
      await finalizeMatch(contract, id);
      const margin = Number((await contract.getMatch(id)).clearThreshold) - 1;
      const expected = margin >= 16 ? 0n : margin >= 8 ? 1n : 2n;
      expect(mood).to.eq(expected);
    });

    it("mood counts the noise other players made in the same round", async function () {
      const id = await startMatch(contract, [alice, bob]);
      await contract.connect(alice).peek(id);
      await grab(contract, bob, id, 5);
      await resolveRound(contract, id);
      const seat = await contract.getSeat(id, 0);
      const mood = await fhevm.userDecryptEuint(FhevmType.euint8, seat.mood, address, alice);
      await contract.connect(alice).flee(id);
      await contract.connect(bob).flee(id);
      await resolveRound(contract, id);
      await finalizeMatch(contract, id);
      const margin = Number((await contract.getMatch(id)).clearThreshold) - 5;
      expect(mood).to.eq(margin >= 16 ? 0n : margin >= 8 ? 1n : 2n);
    });

    it("only the owner can decrypt a bag", async function () {
      const id = await startMatch(contract, [alice, bob]);
      await grab(contract, alice, id, 4);
      expect(await bagOf(id, 0, alice)).to.eq(4n);
      const seat = await contract.getSeat(id, 0);
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, seat.bag, address, bob)).to.be.rejected;
    });

    it("grabs, threshold and noise stay secret until the match ends", async function () {
      const id = await startMatch(contract, [alice, bob]);
      await grab(contract, alice, id, 4);
      await grab(contract, bob, id, 2);
      const seat = await contract.getSeat(id, 0);
      // Not even the grabber can decrypt the per-round grab, and nobody can publicly decrypt it.
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, seat.grabs[0], address, alice)).to.be.rejected;
      await expect(fhevm.publicDecrypt([seat.grabs[0]])).to.be.rejected;
      // Only the wake check is public mid-match.
      await expect(contract.revealHandles(id)).to.be.revertedWithCustomError(contract, "WrongPhase");
      const { woke } = await decryptRound(contract, id);
      expect(woke).to.eq(false);
    });
  });

  describe("decryption proofs", function () {
    it("rejects a forged round result", async function () {
      const id = await startMatch(contract, [alice]);
      await grab(contract, alice, id, 1);
      const { woke, proof } = await decryptRound(contract, id);
      await expectKmsRejection(contract.finalizeRound(id, !woke, proof));
      await expectKmsRejection(contract.finalizeRound(id, woke, "0x"));
      await expectKmsRejection(
        contract.finalizeRound(id, woke, ethers.hexlify(ethers.randomBytes(proof.length / 2 - 1))),
      );
      await contract.finalizeRound(id, woke, proof);
    });

    it("rejects a replayed round proof", async function () {
      const id = await startMatch(contract, [alice]);
      await grab(contract, alice, id, 1);
      const round1 = await decryptRound(contract, id);
      await contract.finalizeRound(id, round1.woke, round1.proof);
      // Same proof again in the acting phase.
      await expect(contract.finalizeRound(id, round1.woke, round1.proof)).to.be.revertedWithCustomError(
        contract,
        "WrongPhase",
      );
      // Same proof in the next round's decryption phase: the handle has changed.
      await grab(contract, alice, id, 1);
      await expectKmsRejection(contract.finalizeRound(id, round1.woke, round1.proof));
      await resolveRound(contract, id);
    });

    it("rejects forged, reordered and replayed final reveals", async function () {
      this.timeout(120_000);
      const id = await startMatch(contract, [alice, bob]);
      await grab(contract, alice, id, 3);
      await grab(contract, bob, id, 1);
      await resolveRound(contract, id);
      await contract.connect(alice).flee(id);
      await contract.connect(bob).flee(id);
      await resolveRound(contract, id);

      const { handles, values, proof } = await decryptFinal(contract, id);
      expect(handles.length).to.eq(3); // threshold + two grabs

      // Forged: Bob claims a bigger grab.
      const forged = [...values];
      forged[2] = 5;
      await expectKmsRejection(contract.finalizeMatch(id, forged, proof));

      // Reordered values with the original proof.
      const swapped = [values[0], values[2], values[1]];
      await expectKmsRejection(contract.finalizeMatch(id, swapped, proof));

      // A valid proof for a different handle order.
      const reordered = [handles[0], handles[2], handles[1]];
      const res = await fhevm.publicDecrypt(reordered);
      await expectKmsRejection(contract.finalizeMatch(id, swapped, res.decryptionProof));
      await expectKmsRejection(contract.finalizeMatch(id, values, res.decryptionProof));

      // Wrong length.
      await expect(contract.finalizeMatch(id, values.slice(0, 2), proof)).to.be.revertedWithCustomError(
        contract,
        "BadClearValues",
      );

      await contract.finalizeMatch(id, values, proof);
      await expect(contract.finalizeMatch(id, values, proof)).to.be.revertedWithCustomError(contract, "WrongPhase");

      // Replay into another match: proof is bound to the other match's handles.
      const id2 = await startMatch(contract, [alice, bob]);
      await grab(contract, alice, id2, 3);
      await grab(contract, bob, id2, 1);
      await resolveRound(contract, id2);
      await contract.connect(alice).flee(id2);
      await contract.connect(bob).flee(id2);
      await resolveRound(contract, id2);
      await expectKmsRejection(contract.finalizeMatch(id2, values, proof));
      await finalizeMatch(contract, id2);
    });
  });

  describe("timeouts", function () {
    it("forceResolve treats idle players as fled after the deadline", async function () {
      const id = await startMatch(contract, [alice, bob, carol]);
      await grab(contract, alice, id, 2);
      await expect(contract.connect(eve).forceResolve(id)).to.be.revertedWithCustomError(
        contract,
        "DeadlineNotReached",
      );

      await time.increase(61);
      await expect(contract.connect(eve).forceResolve(id))
        .to.emit(contract, "ActionSubmitted")
        .withArgs(id, 1, 1, Action.Flee)
        .and.to.emit(contract, "RoundPending");

      const m = await contract.getMatch(id);
      expect(m.phase).to.eq(Phase.AwaitingRound);
      expect(m.humansInside).to.eq(1);
      const seats = await contract.getSeats(id);
      expect(seats[1].fled && seats[2].fled).to.eq(true);
      expect(seats[0].fled).to.eq(false);

      await resolveRound(contract, id);
      expect((await contract.getMatch(id)).round).to.eq(2);
      await expect(contract.connect(eve).forceResolve(id)).to.be.revertedWithCustomError(
        contract,
        "DeadlineNotReached",
      );
    });

    it("ends the match when every idle player is forced out", async function () {
      await contract.connect(alice).createSolo();
      const id = await lastMatchId(contract);
      await time.increase(61);
      await contract.forceResolve(id);
      expect(await resolveRound(contract, id)).to.eq(false); // ghosts make at most 16 noise vs 24+
      expect((await contract.getMatch(id)).phase).to.eq(Phase.AwaitingFinal);
      await finalizeMatch(contract, id);
    });

    it("forceResolve only works while players are acting", async function () {
      const id = await startMatch(contract, [alice]);
      await grab(contract, alice, id, 1);
      await time.increase(61);
      await expect(contract.forceResolve(id)).to.be.revertedWithCustomError(contract, "WrongPhase");
    });
  });

  describe("ghosts", function () {
    it("worst-case noise fits in euint8", async function () {
      const ghostRange = Number(await contract.GHOST_GRAB_RANGE());
      const rounds = Number(await contract.MAX_ROUNDS());
      const maxGrab = Number(await contract.MAX_GRAB());
      expect(ghostRange).to.eq(8);
      expect(maxGrab * rounds + Number(await contract.SOLO_GHOSTS()) * ghostRange * rounds).to.eq(168);
      expect(Number(await contract.MAX_SEATS()) * maxGrab * rounds).to.eq(160);
    });

    it("grab 1 to 8 coins while inside", async function () {
      this.timeout(300_000);
      const grabs: number[] = [];
      for (let game = 0; game < 4; game++) {
        await contract.connect(alice).createSolo();
        const id = await lastMatchId(contract);
        let m = await contract.getMatch(id);
        while (m.phase === Phase.Acting) {
          await grab(contract, alice, id, 1);
          await resolveRound(contract, id);
          m = await contract.getMatch(id);
        }
        await finalizeMatch(contract, id);
        const seats = await contract.getSeats(id);
        for (const g of [seats[1], seats[2]]) {
          for (let r = 0; r < Number(m.round); r++) {
            const v = Number(g.clearGrabs[r]);
            if (v > 0) grabs.push(v);
          }
        }
      }
      expect(Math.min(...grabs)).to.be.gte(1);
      expect(Math.max(...grabs)).to.be.lte(8);
      // With dozens of samples, a grab above the old maximum of 4 is all but certain.
      expect(grabs.some((v) => v > 4)).to.eq(true);
      console.log(
        `      ${grabs.length} ghost grabs, mean ${(grabs.reduce((a, b) => a + b, 0) / grabs.length).toFixed(2)}`,
      );
    });
  });

  describe("full solo match", function () {
    it("plays to the end, and the reveal is consistent with every public result", async function () {
      this.timeout(300_000);
      for (let game = 0; game < 3; game++) {
        await contract.connect(alice).createSolo();
        const id = await lastMatchId(contract);
        const wakeResults: boolean[] = [];
        const gas: bigint[] = [];

        let m = await contract.getMatch(id);
        while (m.phase === Phase.Acting) {
          const round = Number(m.round);
          let tx;
          if (round === 2) tx = await contract.connect(alice).peek(id);
          else if (round === 6) tx = await contract.connect(alice).flee(id);
          else tx = await grab(contract, alice, id, 3);
          gas.push((await tx.wait())!.gasUsed);
          wakeResults.push(await resolveRound(contract, id));
          m = await contract.getMatch(id);
        }
        expect(m.phase).to.eq(Phase.AwaitingFinal);
        await finalizeMatch(contract, id);
        m = await contract.getMatch(id);
        const seats = await contract.getSeats(id);
        const t = Number(m.clearThreshold);
        const rounds = Number(m.round);

        // Ghost behaviour: 1..8 coins while inside, 0 forever after leaving.
        for (const g of [seats[1], seats[2]]) {
          let left = false;
          for (let r = 0; r < rounds; r++) {
            const v = Number(g.clearGrabs[r]);
            if (left) expect(v).to.eq(0);
            else if (v === 0) left = true;
            else expect(v).to.be.within(1, 8);
          }
        }

        // Fairness: replay noise from revealed grabs and compare with each public wake result.
        let noise = 0;
        for (let r = 0; r < rounds; r++) {
          for (const s of seats) noise += Number(s.clearGrabs[r]);
          expect(noise >= t).to.eq(wakeResults[r], `round ${r + 1}`);
        }
        expect(m.woke).to.eq(wakeResults[rounds - 1]);

        const desc = seats
          .map(
            (s, i) =>
              `${i === 0 ? "you" : `ghost${i}`}=${s.finalBag}${s.escaped ? "" : "(caught)"}${s.winner ? "*" : ""}`,
          )
          .join(" ");
        console.log(
          `      solo #${game + 1}: T=${t}, rounds=${rounds}, woke=${m.woke}, ${desc}, max action gas=${gas.reduce((a, b) => (a > b ? a : b))}`,
        );
      }
    });
  });

  describe("full solo match, 8 quiet rounds", function () {
    it("the dragon never wakes, every thief escapes, and the largest reveal (25 values) settles", async function () {
      this.timeout(600_000);
      // Ghosts are random, so search for a quiet history: before each round take a snapshot; if the
      // round would wake the dragon, roll back, mine a block (the mock's random seed mixes in the
      // previous blockhash and timestamp) and play the round again. The player grabs every round,
      // which gives the biggest possible reveal: threshold + 8 player grabs + 16 ghost grabs.
      // If a round finds no quiet outcome (the noise is already too close to the threshold), the
      // search starts over with a new match.
      const amounts = [1, 2, 1, 1, 2, 1, 1, 1];
      // The mock coprocessor reads events from the last block it processed onwards, so after a
      // rollback the chain must move past the old head before new events are seen again.
      async function rewind(snapshot: Awaited<ReturnType<typeof takeSnapshot>>, extra: number) {
        const head = await ethers.provider.getBlockNumber();
        await snapshot.restore();
        await mine(head - (await ethers.provider.getBlockNumber()) + 1 + extra);
      }
      const start = await takeSnapshot();
      let id = 0n;
      let retries = 0;
      let matches = 0;
      search: for (; ; matches++) {
        expect(matches, "no quiet 8-round match found").to.be.lessThan(40);
        if (matches > 0) await rewind(start, matches);
        await contract.connect(alice).createSolo();
        id = await lastMatchId(contract);
        for (let r = 1; r <= 8; r++) {
          for (let attempt = 0; ; attempt++) {
            if (attempt === 25) continue search;
            const snap = await takeSnapshot();
            await grab(contract, alice, id, amounts[r - 1]);
            const { woke } = await decryptRound(contract, id);
            if (!woke) break;
            await rewind(snap, attempt);
            retries++;
          }
          expect(await resolveRound(contract, id)).to.eq(false);
          const view = await contract.getMatch(id);
          expect(view.woke).to.eq(false);
          if (r < 8) {
            expect(view.phase).to.eq(Phase.Acting);
            expect(view.round).to.eq(r + 1);
          }
        }
        break;
      }

      let m = await contract.getMatch(id);
      expect(m.phase).to.eq(Phase.AwaitingFinal);
      expect(m.round).to.eq(8);
      expect(m.wakeRound).to.eq(0);

      const handles = await contract.revealHandles(id);
      expect(handles.length).to.eq(1 + 8 + 16);
      const { values, proof } = await decryptFinal(contract, id);
      const tx = await contract.finalizeMatch(id, values, proof);
      const gas = (await tx.wait())!.gasUsed;
      await expect(tx).to.emit(contract, "MatchFinished");

      m = await contract.getMatch(id);
      const seats = await contract.getSeats(id);
      expect(m.phase).to.eq(Phase.Finished);
      expect(m.woke).to.eq(false);
      // Nobody was caught: after 8 quiet rounds everyone still inside escapes.
      for (const s of seats) expect(s.escaped).to.eq(true);
      expect(seats[0].finalBag).to.eq(amounts.reduce((a, b) => a + b, 0));
      expect(await bagOf(id, 0, alice)).to.eq(BigInt(seats[0].finalBag));

      // The reveal agrees with every public round result: the noise never reached the threshold.
      const t = Number(m.clearThreshold);
      expect(t).to.be.within(24, 55);
      let noise = 0;
      for (let r = 0; r < 8; r++) {
        for (const s of seats) noise += Number(s.clearGrabs[r]);
        expect(noise).to.be.lessThan(t, `round ${r + 1}`);
      }
      // Winners: the largest bag among escapees (ties share).
      const top = Math.max(...seats.map((s) => Number(s.finalBag)));
      expect(m.topBag).to.eq(top);
      const mask = seats.reduce((acc, s, i) => (Number(s.finalBag) === top ? acc | (1 << i) : acc), 0);
      expect(await contract.winnerMask(id)).to.eq(mask);
      console.log(
        `      8 quiet rounds: T=${t}, final noise=${noise}, bags=${seats.map((s) => s.finalBag).join("/")}, ` +
          `winners=0b${mask.toString(2)}, round retries=${retries}, restarts=${matches}, finalizeMatch gas (25 values)=${gas}`,
      );
    });
  });

  // Helpers bound to this suite's contract.
  async function finalArgs(id: bigint): Promise<[number[], string]> {
    const { values, proof } = await decryptFinal(contract, id);
    return [values, proof];
  }
});

/** Matcher for a revealed threshold of a match with `seats` seats. */
function anyThreshold(seats: number) {
  return (t: bigint) => t >= BigInt(8 * seats) && t <= BigInt(8 * seats + 31);
}
