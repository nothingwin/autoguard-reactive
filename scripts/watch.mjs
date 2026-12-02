// Patient watcher for the reactive delivery (Lasna indexing of Base Sepolia
// can lag). Polls: Lasna events from the RSC (PositionTracked /
// ProtectionTriggered / Callback) and Base ProtectionExecuted via publicnode.
// Read-only. Prints hashes when found; updates deployments.json loop section.
import { readFileSync, writeFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { ethers } from "ethers";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const RSC = "0xE4F086C04310079f08302dCAc7c786f3132aFF9F";
const VAULT = "0x83264080D6B71CbE27D7A775b7704aeB3295eB56";
const RSC_DEPLOY_BLOCK = 9788670;
const BASE_FROM = 66540457;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const lasna = new ethers.JsonRpcProvider("https://lasna-rpc.rnk.dev/", 5318007);
const base = new ethers.JsonRpcProvider("https://base-sepolia-rpc.publicnode.com", 84532);

const T = {
  tracked: ethers.id("PositionTracked(uint256,uint256)"),
  triggered: ethers.id("ProtectionTriggered(uint256,uint256,uint256)"),
  callback: ethers.id("Callback(uint256,address,uint64,bytes)"),
  executed: ethers.id("ProtectionExecuted(uint256,address,uint256,uint256)"),
};

async function logs(provider, filter) {
  try {
    return await provider.getLogs(filter);
  } catch (e) {
    console.log(`[watch] getLogs err: ${e.message.slice(0, 70)}`);
    return [];
  }
}

async function main() {
  let reactiveTx = null;
  let callbackTx = null;
  let trackedTx = null;
  for (let i = 0; i < 50; i++) {
    const lt = await logs(lasna, { address: RSC, fromBlock: RSC_DEPLOY_BLOCK, topics: [T.tracked] });
    if (lt.length && !trackedTx) {
      trackedTx = lt[0].transactionHash;
      console.log(`[watch] PositionTracked reactive tx=${trackedTx}`);
    }
    const lg = await logs(lasna, { address: RSC, fromBlock: RSC_DEPLOY_BLOCK, topics: [T.triggered] });
    if (lg.length && !reactiveTx) {
      reactiveTx = lg[0].transactionHash;
      console.log(`[watch] ProtectionTriggered reactive tx=${reactiveTx}`);
    }
    if (!reactiveTx) {
      const lc = await logs(lasna, { address: RSC, fromBlock: RSC_DEPLOY_BLOCK, topics: [T.callback] });
      if (lc.length) {
        reactiveTx = lc[0].transactionHash;
        console.log(`[watch] Callback event reactive tx=${reactiveTx}`);
      }
    }
    const le = await logs(base, { address: VAULT, fromBlock: BASE_FROM, topics: [T.executed] });
    if (le.length) {
      callbackTx = le[0].transactionHash;
      console.log(`[watch] ProtectionExecuted callback tx=${callbackTx}`);
    }
    console.log(`[watch] poll ${i}: tracked=${!!trackedTx} reactive=${!!reactiveTx} callback=${!!callbackTx}`);
    if (reactiveTx && callbackTx) break;
    await sleep(30000);
  }
  console.log(`[watch] RESULT trackedTx=${trackedTx} reactiveTx=${reactiveTx} callbackTx=${callbackTx}`);
  if (reactiveTx && callbackTx) {
    const dep = JSON.parse(readFileSync(path.join(ROOT, "deployments.json"), "utf8"));
    dep.loop = {
      ...(dep.loop || {}),
      openPositionTx: "0x440a7aaa808c936bc71f8bae2b204d3c481d96d9dfad42da0e4d75a2b203cdce",
      positionId: "1",
      entryPrice: "2000",
      stopPrice: "1700",
      dipNoBreachTx: "0x3c6e5bd727458a28e0b3eafbd0f8ada293138fccdac500d48c000f67f3444c2d",
      crashTx: "0xaa221fda00ed1828d0aa23e1aeee9fc2840ae05580d9aa9a234dabf0f3826d0c",
      positionTrackedTxLasna: trackedTx,
      reactiveTxLasna: reactiveTx,
      callbackTxBase: callbackTx,
      protectionExecuted: true,
      ranAt: new Date().toISOString(),
    };
    writeFileSync(path.join(ROOT, "deployments.json"), JSON.stringify(dep, null, 2));
    console.log("[watch] deployments.json updated — FULL LOOP PROVEN ✅");
  } else {
    console.log("[watch] window over, loop not complete yet");
    process.exit(2);
  }
}

main().catch((e) => {
  console.error("[watch] ERROR", e.message);
  process.exit(1);
});
