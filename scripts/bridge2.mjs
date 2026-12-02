// Top up Base Sepolia ETH via the official L1StandardBridge on Ethereum Sepolia.
// Signing: airdrop-engine wallet-ops mainSigner() — vault decrypted in memory only.
import { ethers } from "ethers";
import { mainSigner, BOS_ADDRESS } from "../../../airdrop-engine/src/wallet-ops.mjs";

const SEPOLIA_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
const BASE_LOGS_RPC = "https://base-sepolia-rpc.publicnode.com";
const L1_BRIDGE = "0xfd0Bf71F60660E2f608ed56e1659C450eB113120";
const AMOUNT = ethers.parseEther("0.03");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const l1 = new ethers.JsonRpcProvider(SEPOLIA_RPC, 11155111);
  const l2 = new ethers.JsonRpcProvider(BASE_LOGS_RPC, 84532);
  const signer = mainSigner().connect(l1);
  if (signer.address.toLowerCase() !== BOS_ADDRESS.toLowerCase()) throw new Error("signer mismatch");
  const before1 = await l1.getBalance(signer.address);
  const before2 = await l2.getBalance(signer.address);
  console.log(`[bridge2] sepolia=${ethers.formatEther(before1)} ETH base=${ethers.formatEther(before2)} ETH`);
  if (before1 < AMOUNT + ethers.parseEther("0.005")) throw new Error("Sepolia balance too low");

  const bridge = new ethers.Contract(
    L1_BRIDGE,
    ["function depositETH(uint32 _minGasLimit, bytes _extraData) payable"],
    signer
  );
  const tx = await bridge.depositETH(200_000, "0x", { value: AMOUNT });
  console.log(`[bridge2] depositETH tx=${tx.hash}`);
  await tx.wait();
  console.log("[bridge2] L1 confirmed, waiting for L2 credit…");
  for (let i = 0; i < 40; i++) {
    await sleep(15_000);
    const now = await l2.getBalance(signer.address);
    console.log(`[bridge2] poll ${i}: base=${ethers.formatEther(now)}`);
    if (now >= before2 + AMOUNT - ethers.parseEther("0.0001")) {
      console.log("[bridge2] L2 credited ✅");
      return;
    }
  }
  throw new Error("L2 credit not seen within ~10 min");
}

main().catch((e) => {
  console.error("[bridge2] ERROR", e.message);
  process.exit(1);
});
