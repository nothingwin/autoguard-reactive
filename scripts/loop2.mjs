// Run + prove the AutoGuard v2 loop on the Omni stack:
//   openPosition(0.005 ETH, entry 2000, stop 1700) -> setPrice(1900) [no trigger expected]
//   -> setPrice(1600) [breach] -> poll for ProtectionTriggered (Lasna) + ProtectionExecuted (Base)
// Signing: airdrop-engine wallet-ops mainSigner() — vault decrypted in memory only.
import { readFileSync, writeFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { ethers } from "ethers";
import { mainSigner, BOS_ADDRESS } from "../../../airdrop-engine/src/wallet-ops.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE_RPC = "https://sepolia.base.org";
const BASE_LOGS_RPC = "https://base-sepolia-rpc.publicnode.com";
const LASNA_RPC = "https://lasna-rpc.rnk.dev/";
const FEED = "0xE4F086C04310079f08302dCAc7c786f3132aFF9F";

const artifact = (n) => JSON.parse(readFileSync(path.join(ROOT, "build", `${n}.json`), "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const dep = JSON.parse(readFileSync(path.join(ROOT, "deployments-omni.json"), "utf8"));
  const RSC = dep.rsc.address;
  const VAULT = dep.vault.address;

  const baseProvider = new ethers.JsonRpcProvider(BASE_RPC, 84532);
  const logsProvider = new ethers.JsonRpcProvider(BASE_LOGS_RPC, 84532);
  const lasnaProvider = new ethers.JsonRpcProvider(LASNA_RPC, 5318007);
  const baseSigner = mainSigner().connect(baseProvider);
  if (baseSigner.address.toLowerCase() !== BOS_ADDRESS.toLowerCase()) throw new Error("signer mismatch");

  const feed = new ethers.Contract(FEED, artifact("MockPriceFeed").abi, baseSigner);
  const vault = new ethers.Contract(VAULT, artifact("GuardedVaultV2").abi, baseSigner);
  const vaultRead = new ethers.Contract(VAULT, artifact("GuardedVaultV2").abi, logsProvider);
  const rscRead = new ethers.Contract(RSC, artifact("AutoGuardReactiveV2").abi, lasnaProvider);

  const lasnaFrom = await lasnaProvider.getBlockNumber();
  console.log(`[loop2] lasnaFrom=${lasnaFrom} rsc=${RSC} vault=${VAULT}`);

  // 1) Open position: 0.005 ETH, entry 2000, stop 1700
  const openTx = await vault.openPosition(2000n, 1700n, { value: ethers.parseEther("0.005") });
  console.log(`[loop2] openPosition tx=${openTx.hash}`);
  const openRc = await openTx.wait();
  const positionId = await vault.nextPositionId();
  console.log(`[loop2] positionId=${positionId} block=${openRc.blockNumber}`);
  const baseFrom = openRc.blockNumber;

  // 2) Price 1900 (above stop) — must NOT trigger
  const p1 = await feed.setPrice(1900n);
  console.log(`[loop2] setPrice(1900) tx=${p1.hash}`);
  await p1.wait();

  console.log("[loop2] waiting 150s — position must stay active at price 1900");
  await sleep(150_000);
  let pos = await vaultRead.positions(positionId);
  console.log(`[loop2] after 1900: active=${pos.active} (expect true)`);
  dep.loop = {
    openPositionTx: openTx.hash,
    positionId: Number(positionId),
    setPrice1900Tx: p1.hash,
    stillActiveAt1900: pos.active,
  };
  writeFileSync(path.join(ROOT, "deployments-omni.json"), JSON.stringify(dep, null, 2));
  if (!pos.active) throw new Error("FALSE TRIGGER at price 1900");

  // 3) Crash price to 1600 (below stop 1700) — must trigger end-to-end
  const p2 = await feed.setPrice(1600n);
  console.log(`[loop2] setPrice(1600) tx=${p2.hash}`);
  await p2.wait();
  dep.loop.setPrice1600Tx = p2.hash;
  writeFileSync(path.join(ROOT, "deployments-omni.json"), JSON.stringify(dep, null, 2));

  const trigTopic = ethers.id("ProtectionTriggered(uint256,uint256,uint256)");
  const cbReqTopic = ethers.id("CallbackRequest(uint256,address,address,uint8,bytes)");
  const execTopic = ethers.id("ProtectionExecuted(uint256,address,uint256,uint256)");

  for (let i = 0; i < 60; i++) {
    await sleep(20_000);
    let trig = [], cbreq = [], exec = [];
    try {
      trig = await lasnaProvider.getLogs({ address: RSC, topics: [trigTopic], fromBlock: lasnaFrom, toBlock: "latest" });
    } catch (e) { console.log("[loop2] lasna trig poll err:", e.message.slice(0, 80)); }
    try {
      cbreq = await lasnaProvider.getLogs({ address: "0x8888888888888888888888888888888888888888", topics: [cbReqTopic], fromBlock: lasnaFrom, toBlock: "latest" });
    } catch (e) { console.log("[loop2] lasna cbreq poll err:", e.message.slice(0, 80)); }
    try {
      exec = await logsProvider.getLogs({ address: VAULT, topics: [execTopic], fromBlock: baseFrom, toBlock: "latest" });
    } catch (e) { console.log("[loop2] base exec poll err:", e.message.slice(0, 80)); }
    pos = await vaultRead.positions(positionId).catch(() => pos);
    const rscBal = await lasnaProvider.getBalance(RSC).catch(() => -1n);
    console.log(`[loop2] poll ${i}: triggered=${trig.length} callbackRequest=${cbreq.length} executed=${exec.length} active=${pos.active} rscBal=${rscBal >= 0n ? ethers.formatEther(rscBal) : "?"}`);
    if (exec.length > 0) {
      dep.loop.reactiveTxLasna = trig.length ? trig[0].transactionHash : (cbreq.length ? cbreq[0].transactionHash : null);
      dep.loop.callbackRequestTx = cbreq.length ? cbreq[0].transactionHash : null;
      dep.loop.callbackTxBase = exec[0].transactionHash;
      dep.loop.protectionExecutedBlock = exec[0].blockNumber;
      dep.loop.closedAt1600 = !pos.active;
      writeFileSync(path.join(ROOT, "deployments-omni.json"), JSON.stringify(dep, null, 2));
      console.log("[loop2] LOOP PROVEN ✅", JSON.stringify(dep.loop, null, 2));
      return;
    }
  }
  dep.loop.timeout = "no ProtectionExecuted within ~20 min of the crash tx";
  writeFileSync(path.join(ROOT, "deployments-omni.json"), JSON.stringify(dep, null, 2));
  console.log("[loop2] TIMEOUT — loop not proven in window");
}

main().catch((e) => {
  console.error("[loop2] ERROR", e.message);
  process.exit(1);
});
