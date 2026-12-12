import { FhevmType } from "@fhevm/hardhat-plugin";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { expect } from "chai";
import { deployments, ethers, fhevm } from "hardhat";
import { HushHoard } from "../types";
import { Phase, decryptFinal, decryptRound, grab } from "./helpers";

/**
 * End-to-end matches against the real Zama protocol on Sepolia.
 * Run after `npx hardhat deploy --network sepolia` with:
 *   npx hardhat test test/HushHoardSepolia.ts --network sepolia
 * The two-player match needs accounts 0 and 1 of the configured mnemonic to hold Sepolia ETH.
 * Every round decryption latency is logged.
 */
describe("HushHoardSepolia", function () {
  let contract: HushHoard;
  let address: string;
  let p0: HardhatEthersSigner;
  let p1: HardhatEthersSigner;

  before(async function () {
    if (fhevm.isMock) {
      console.warn("This suite only runs on Sepolia.");
      this.skip();
    }
    const d = await deployments.get("HushHoard");
    address = d.address;
    contract = (await ethers.getContractAt("HushHoard", address)) as unknown as HushHoard;
    [p0, p1] = await ethers.getSigners();
  });

  async function send(label: string, txp: Promise<{ wait: () => Promise<unknown> }>) {
    const t0 = Date.now();
    const tx = await txp;
    await tx.wait();
    console.log(`      ${label}: ${Date.now() - t0} ms`);
  }

  async function resolve(id: bigint): Promise<boolean> {
    const t0 = Date.now();
    const { woke, proof } = await decryptRound(contract, id);
    const tDecrypt = Date.now() - t0;
    await (await contract.finalizeRound(id, woke, proof)).wait();
    console.log(`      round decrypt ${tDecrypt} ms, finalizeRound total ${Date.now() - t0} ms, woke=${woke}`);
    return woke;
  }

  async function finish(id: bigint) {
    const t0 = Date.now();
    const { values, proof } = await decryptFinal(contract, id);
    await (await contract.finalizeMatch(id, values, proof)).wait();
    const m = await contract.getMatch(id);
    console.log(
      `      final reveal ${Date.now() - t0} ms: threshold=${m.clearThreshold} woke=${m.woke} topBag=${m.topBag} winners=${await contract.winnerMask(id)}`,
    );
  }

  it("plays a full solo match", async function () {
    this.timeout(30 * 60_000);
    await send("createSolo", contract.connect(p0).createSolo());
    const id = await contract.matchCount();

    let m = await contract.getMatch(id);
    while (m.phase === Phase.Acting) {
      if (m.round === 2n) await send("peek", contract.connect(p0).peek(id));
      else if (m.round === 4n) await send("flee", contract.connect(p0).flee(id));
      else await send("grab (encrypt + tx)", grab(contract, p0, id, 3));
      await resolve(id);
      m = await contract.getMatch(id);
    }

    const seat = await contract.getSeat(id, 0);
    const t0 = Date.now();
    const bag = await fhevm.userDecryptEuint(FhevmType.euint8, seat.bag, address, p0);
    console.log(`      user decrypt bag=${bag}: ${Date.now() - t0} ms`);

    await finish(id);
    expect((await contract.getMatch(id)).phase).to.eq(Phase.Finished);
  });

  it("plays a two-player match", async function () {
    this.timeout(30 * 60_000);
    await send("createMatch", contract.connect(p0).createMatch());
    const id = await contract.matchCount();
    await send("join", contract.connect(p1).join(id));
    await send("start", contract.connect(p0).start(id));

    let m = await contract.getMatch(id);
    while (m.phase === Phase.Acting) {
      const s = await contract.getSeats(id);
      if (!s[0].fled) await send("p0 grab", grab(contract, p0, id, 4));
      if (!s[1].fled) {
        if (m.round === 3n) await send("p1 flee", contract.connect(p1).flee(id));
        else await send("p1 grab", grab(contract, p1, id, 2));
      }
      await resolve(id);
      m = await contract.getMatch(id);
    }
    await finish(id);
    expect((await contract.getMatch(id)).phase).to.eq(Phase.Finished);
  });
});
