import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { HushHoard, HushHoard__factory } from "../types";

export const Phase = { Lobby: 0n, Acting: 1n, AwaitingRound: 2n, AwaitingFinal: 3n, Finished: 4n } as const;
export const Action = { None: 0n, Grab: 1n, Peek: 2n, Flee: 3n } as const;

export async function deployHushHoard(turnTimeout = 60) {
  const factory = (await ethers.getContractFactory("HushHoard")) as HushHoard__factory;
  const contract = (await factory.deploy(turnTimeout)) as HushHoard;
  const address = await contract.getAddress();
  return { contract, address };
}

/** Id of the match created by the last createSolo/createMatch call of the deployed contract. */
export async function lastMatchId(contract: HushHoard): Promise<bigint> {
  return contract.matchCount();
}

export async function grab(contract: HushHoard, player: HardhatEthersSigner, id: bigint, amount: number) {
  const address = await contract.getAddress();
  const enc = await fhevm.createEncryptedInput(address, player.address).add8(amount).encrypt();
  return contract.connect(player).grab(id, enc.handles[0], enc.inputProof);
}

function valueFor(clearValues: Record<string, unknown>, handle: string): unknown {
  const key = Object.keys(clearValues).find((k) => k.toLowerCase() === handle.toLowerCase());
  if (key === undefined) throw new Error(`No clear value for handle ${handle}`);
  return clearValues[key];
}

/** Publicly decrypt the current round's wake check. */
export async function decryptRound(contract: HushHoard, id: bigint) {
  const view = await contract.getMatch(id);
  const handle = view.wokeHandle;
  const res = await fhevm.publicDecrypt([handle]);
  return { handle, woke: valueFor(res.clearValues, handle) as boolean, proof: res.decryptionProof };
}

/** Decrypt and submit the current round's result. Returns whether the dragon woke. */
export async function resolveRound(contract: HushHoard, id: bigint, caller?: HardhatEthersSigner): Promise<boolean> {
  const { woke, proof } = await decryptRound(contract, id);
  const c = caller ? contract.connect(caller) : contract;
  await (await c.finalizeRound(id, woke, proof)).wait();
  return woke;
}

/** Publicly decrypt every end-of-match handle in the order the contract expects. */
export async function decryptFinal(contract: HushHoard, id: bigint) {
  const handles = await contract.revealHandles(id);
  const res = await fhevm.publicDecrypt([...handles]);
  const values = handles.map((h) => Number(valueFor(res.clearValues, h) as bigint));
  return { handles: [...handles], values, proof: res.decryptionProof, abi: res.abiEncodedClearValues };
}

export async function finalizeMatch(contract: HushHoard, id: bigint) {
  const { values, proof } = await decryptFinal(contract, id);
  await (await contract.finalizeMatch(id, values, proof)).wait();
  return values;
}

/** Start a multiplayer match with the given humans (first one hosts). */
export async function startMatch(contract: HushHoard, players: HardhatEthersSigner[]): Promise<bigint> {
  await (await contract.connect(players[0]).createMatch()).wait();
  const id = await lastMatchId(contract);
  for (const p of players.slice(1)) {
    await (await contract.connect(p).join(id)).wait();
  }
  await (await contract.connect(players[0]).start(id)).wait();
  return id;
}

// Errors raised by the KMS verifier when a public decryption proof does not match.
const KMS_ERRORS = [
  "KMSInvalidSigner(address)",
  "EmptyDecryptionProof()",
  "DeserializingDecryptionProofFail()",
  "InvalidKMSSignatures()",
  "KMSSignatureThresholdNotReached(uint256)",
  "KMSZeroSignature()",
  // OpenZeppelin ECDSA, called by the KMS verifier to recover each signer: random proof bytes can fail here first.
  "ECDSAInvalidSignature()",
  "ECDSAInvalidSignatureLength(uint256)",
  "ECDSAInvalidSignatureS(bytes32)",
];
const KMS_SELECTORS = KMS_ERRORS.map((sig) => ethers.id(sig).slice(2, 10));
const KMS_NAMES = KMS_ERRORS.map((sig) => sig.slice(0, sig.indexOf("(")).toLowerCase());

/** Asserts that a transaction is rejected by KMS proof verification (not by any other check). */
export async function expectKmsRejection(tx: Promise<unknown>) {
  try {
    await tx;
  } catch (e: unknown) {
    const err = e as { data?: string; message?: string };
    const text = `${err.data ?? ""} ${err.message ?? ""}`.toLowerCase();
    // The node reports a decoded error by name ("custom error 'X'"), a raw revert by its selector.
    if (KMS_SELECTORS.some((sel) => text.includes(sel))) return;
    if (KMS_NAMES.some((name) => text.includes(`custom error '${name}`))) return;
    throw new Error(`Reverted, but not by KMS verification: ${err.message}`);
  }
  throw new Error("Expected a KMS verification revert, but the transaction succeeded");
}
