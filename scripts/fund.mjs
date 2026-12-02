// Funding step (faucet first, per house rules):
// 1) Reactive faucet on Ethereum Sepolia: request(burn) + 0.05 ETH -> 5 lREACT on Lasna.
// 2) Bridge 0.06 ETH Ethereum Sepolia -> Base Sepolia via L1StandardBridge (depositETH).
// Signing: airdrop-engine wallet-ops mainSigner() — vault decrypted in memory only.
import { ethers } from "ethers";
import { mainSigner, BOS_ADDRESS } from "../../../airdrop-engine/src/wallet-ops.mjs";

const SEPOLIA_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
const LASNA_RPC = "https://lasna-rpc.rnk.dev/";
const BASE_RPC = "https://sepolia.base.org";
const FAUCET = "0x9b9BB25f1A81078C544C829c5EB7822d747Cf434";
const L1_BRIDGE = "0xfd0Bf71F60660E2f608ed56e1659C450eB113120";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const sep = new ethers.JsonRpcProvider(SEPOLIA_RPC, 11155111);
  const signer = mainSigner().connect(sep);
  if (signer.address.toLowerCase() !== BOS_ADDRESS.toLowerCase()) throw new Error("signer mismatch");
  const bal0 = await sep.getBalance(signer.address);
  console.log(`[fund] signer=${signer.address} sepolia=${ethers.formatEther(bal0)} ETH`);
  if (bal0 < ethers.parseEther("0.12")) throw new Error("not enough Sepolia ETH for faucet+bridge");

  // 1) Reactive faucet: request(address) payable
  const faucet = new ethers.Contract(
    FAUCET,
    ["function request(address recipient) payable"],
    signer
  );
  const tx1 = await faucet.request(signer.address, { value: ethers.parseEther("0.05") });
  console.log(`[fund] faucet request tx=${tx1.hash}`);
  await tx1.wait();
  console.log("[fund] faucet request confirmed; lREACT arrives on Lasna async");

  // 2) Bridge ETH to Base Sepolia
  const bridge = new ethers.Contract(
    L1_BRIDGE,
    ["function depositETH(uint32 _minGasLimit, bytes _extraData) payable"],
    signer
  );
  const tx2 = await bridge.depositETH(200000, "0x", { value: ethers.parseEther("0.06") });
  console.log(`[fund] bridge depositETH tx=${tx2.hash}`);
  await tx2.wait();
  console.log("[fund] bridge deposit confirmed on L1; L2 credit takes a few minutes");

  // Poll Lasna + Base balances
  const lasna = new ethers.JsonRpcProvider(LASNA_RPC, 5318007);
  const base = new ethers.JsonRpcProvider(BASE_RPC, 84532);
  for (let i = 0; i < 30; i++) {
    const [lb, bb] = await Promise.all([
      lasna.getBalance(signer.address),
      base.getBalance(signer.address),
    ]);
    console.log(`[fund] poll ${i}: lasna=${ethers.formatEther(lb)} lREACT base=${ethers.formatEther(bb)} ETH`);
    if (lb >= ethers.parseEther("4.9") && bb >= ethers.parseEther("0.059")) {
      console.log("[fund] FUNDING COMPLETE");
      return;
    }
    await sleep(30000);
  }
  console.log("[fund] poll window over — check balances manually");
}

main().catch((e) => {
  console.error("[fund] ERROR", e.message);
  process.exit(1);
});
