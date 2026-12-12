import { ethers, network } from "hardhat";

// Prints the public address and balance of the first two configured accounts. Never prints secrets.
async function main() {
  const signers = (await ethers.getSigners()).slice(0, 2);
  for (const [i, s] of signers.entries()) {
    const balance = await ethers.provider.getBalance(s.address);
    console.log(`account ${i}: ${s.address}  ${ethers.formatEther(balance)} ETH (${network.name})`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
