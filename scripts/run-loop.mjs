// Run the full AutoGuard loop on testnets and collect proof tx hashes:
//   Base: openPosition(stop=1700) @price 2000 -> setPrice(1900) no-breach
//         -> setPrice(1600) breach -> [Lasna reactive tx] -> [Base callback tx]
//         -> ProtectionExecuted + refund verified.
// Signing: airdrop-engine wallet-ops mainSigner().
import { readFileSync, writeFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { ethers } from "ethers";
import { mainSigner } from "../../../airdrop-engine/src/wallet-ops.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE_RPC = "https://sepolia.base.org";
const LASNA_RPC = "https://lasna-rpc.rnk.dev/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const artifact = (n) => JSON.parse(readFileSync(path.join(ROOT, "build", `${n}.json`), "utf8"));

async function main() {
  const dep = JSON.parse(readFileSync(path.join(ROOT, "deployments.json"), "utf8"));
  const feedAddr = dep.contracts.MockPriceFeed.address;
  const vaultAddr = dep.contracts.GuardedVault.address;
  const rscAddr = dep.contracts.AutoGuardReactive.address;

  const base = new ethers.JsonRpcProvider(BASE_RPC, 84532);
  const lasna = new ethers.JsonRpcProvider(LASNA_RPC, 5318007);
  const signer = mainSigner().connect(base);

  const feed = new ethers.Contract(feedAddr, artifact("MockPriceFeed").abi, signer);
  const vault = new ethers.Contract(vaultAddr, artifact("GuardedVault").abi, signer);

  const balBefore = await base.getBalance(signer.address);
  console.log(`[loop] start base balance=${ethers.formatEther(balBefore)} ETH`);

  // 1) Open protected position: 0.01 ETH, stop 1700 (entry price 2000)
  const openTx = await vault.openPosition(1700, { value: ethers.parseEther("0.01") });
  const openRc = await openTx.wait();
  let positionId = null;
  for (const log of openRc.logs) {
    try {
      const parsed = vault.interface.parseLog(log);
      if (parsed && parsed.name === "PositionOpened") positionId = parsed.args.positionId;
    } catch {}
  }
  console.log(`[loop] openPosition tx=${openTx.hash} positionId=${positionId}`);
  if (positionId === null) throw new Error("PositionOpened not found");

  const lasnaStartBlock = await lasna.getBlockNumber();
  const baseStartBlock = openRc.blockNumber;

  // 2) Price dip that does NOT breach (1900 > 1700)
  const dipTx = await feed.setPrice(1900);
  await dipTx.wait();
  console.log(`[loop] setPrice(1900) tx=${dipTx.hash} — waiting 45s, expecting NO trigger`);
  await sleep(45000);
  let pos = await vault.positions(positionId);
  console.log(`[loop] after dip: active=${pos.active} (expect true)`);
  if (!pos.active) throw new Error("position closed on non-breach — logic error");

  // 3) Price crash through the stop (1600 <= 1700)
  const crashTx = await feed.setPrice(1600);
  await crashTx.wait();
  console.log(`[loop] setPrice(1600) tx=${crashTx.hash} — waiting for reactive loop`);

  const callbackTopic = ethers.id("Callback(uint256,address,uint64,bytes)");
  const triggeredTopic = ethers.id("ProtectionTriggered(uint256,uint256,uint256)");
  const executedTopic = ethers.id("ProtectionExecuted(uint256,address,uint256,uint256)");

  let reactiveTx = null;
  let callbackTx = null;
  for (let i = 0; i < 40; i++) {
    await sleep(15000);
    // Lasna: reactive tx emitting Callback / ProtectionTriggered from the RSC
    try {
      const logs = await lasna.getLogs({
        address: rscAddr,
        fromBlock: lasnaStartBlock,
        topics: [triggeredTopic],
      });
      if (logs.length && !reactiveTx) {
        reactiveTx = logs[0].transactionHash;
        console.log(`[loop] Lasna ProtectionTriggered in tx=${reactiveTx}`);
      }
    } catch (e) {
      console.log(`[loop] lasna poll err: ${e.message.slice(0, 80)}`);
    }
    // Base: callback tx executing protection on the vault
    try {
      const logs = await base.getLogs({
        address: vaultAddr,
        fromBlock: baseStartBlock,
        topics: [executedTopic],
      });
      if (logs.length) {
        callbackTx = logs[0].transactionHash;
        console.log(`[loop] Base ProtectionExecuted in tx=${callbackTx}`);
        break;
      }
    } catch (e) {
      console.log(`[loop] base poll err: ${e.message.slice(0, 80)}`);
    }
    pos = await vault.positions(positionId);
    console.log(`[loop] poll ${i}: active=${pos.active} reactiveTx=${reactiveTx ? "found" : "-"}`);
    if (!pos.active && reactiveTx) break;
  }

  pos = await vault.positions(positionId);
  const balAfter = await base.getBalance(signer.address);
  console.log(`[loop] final: active=${pos.active} base balance=${ethers.formatEther(balAfter)} ETH`);
  console.log(`[loop] refund delta (incl. gas/fees) = ${ethers.formatEther(balAfter - balBefore)} ETH`);

  dep.loop = {
    openPositionTx: openTx.hash,
    positionId: positionId.toString(),
    entryPrice: "2000",
    stopPrice: "1700",
    dipNoBreachTx: dipTx.hash,
    crashTx: crashTx.hash,
    reactiveTxLasna: reactiveTx,
    callbackTxBase: callbackTx,
    protectionExecuted: !pos.active,
    ranAt: new Date().toISOString(),
  };
  writeFileSync(path.join(ROOT, "deployments.json"), JSON.stringify(dep, null, 2));
  console.log("[loop] deployments.json updated");
  if (!reactiveTx || !callbackTx || pos.active) {
    console.error("[loop] LOOP INCOMPLETE");
    process.exit(2);
  }
  console.log("[loop] FULL LOOP PROVEN ✅");
}

main().catch((e) => {
  console.error("[loop] ERROR", e.message);
  process.exit(1);
});
