// Run + prove the AutoGuard v3 loop (Omni stack), with pre-flight simulations:
//   openPosition(0.005 ETH, entry 2000, stop 1700)
//   setPrice(1900): simulate executeProtection from the proxy -> expect revert "price above stop"
//                   (proves the callback call path reaches the live price check)
//   setPrice(1600): simulate -> expect SUCCESS; then poll for the real reactive delivery:
//                   ProtectionTriggered (Lasna) + ProtectionExecuted (Base) + position closed.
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
const PROXY = "0x476F44b11F5C942c58f4c8E3d0300E5710743585";

const artifact = (n) => JSON.parse(readFileSync(path.join(ROOT, "build", `${n}.json`), "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const dep = JSON.parse(readFileSync(path.join(ROOT, "deployments-omni-v3.json"), "utf8"));
  const RSC = dep.rsc.address;
  const VAULT = dep.vault.address;

  const baseProvider = new ethers.JsonRpcProvider(BASE_RPC, 84532);
  const logsProvider = new ethers.JsonRpcProvider(BASE_LOGS_RPC, 84532);
  const lasnaProvider = new ethers.JsonRpcProvider(LASNA_RPC, 5318007);
  const baseSigner = mainSigner().connect(baseProvider);
  if (baseSigner.address.toLowerCase() !== BOS_ADDRESS.toLowerCase()) throw new Error("signer mismatch");

  const feed = new ethers.Contract(FEED, artifact("MockPriceFeed").abi, baseSigner);
  const vault = new ethers.Contract(VAULT, artifact("GuardedVaultV3").abi, baseSigner);
  const vaultRead = new ethers.Contract(VAULT, artifact("GuardedVaultV3").abi, logsProvider);
  const vaultIface = new ethers.Interface(artifact("GuardedVaultV3").abi);

  const lasnaFrom = await lasnaProvider.getBlockNumber();
  console.log(`[loop3] lasnaFrom=${lasnaFrom} rsc=${RSC} vault=${VAULT}`);

  // 1) Open position
  const openTx = await vault.openPosition(2000n, 1700n, { value: ethers.parseEther("0.005") });
  console.log(`[loop3] openPosition tx=${openTx.hash}`);
  const openRc = await openTx.wait();
  const positionId = await vault.nextPositionId();
  console.log(`[loop3] positionId=${positionId} block=${openRc.blockNumber}`);
  const baseFrom = openRc.blockNumber;

  // helper: simulate the callback exactly as the proxy would deliver it
  async function simulate(tag) {
    const data = vaultIface.encodeFunctionData("executeProtection", [RSC, positionId]);
    try {
      await logsProvider.call({ from: PROXY, to: VAULT, data, gasLimit: 2_000_000n });
      console.log(`[loop3] simulate @${tag}: SUCCESS (callback would execute)`);
      return "success";
    } catch (e) {
      const d = e.data || "";
      let msg = "empty revert";
      if (d && d.length >= 10) {
        try {
          const [s] = ethers.AbiCoder.defaultAbiCoder().decode(["string"], "0x" + d.slice(10));
          msg = `revert "${s}"`;
        } catch { msg = `revert data ${d.slice(0, 42)}…`; }
      }
      console.log(`[loop3] simulate @${tag}: ${msg}`);
      return msg;
    }
  }

  // 2) Price 1900 (above stop): simulation must reach the price check and revert "price above stop"
  const p1 = await feed.setPrice(1900n);
  console.log(`[loop3] setPrice(1900) tx=${p1.hash}`);
  await p1.wait();
  const sim1 = await simulate("1900");
  if (!sim1.includes("price above stop")) throw new Error(`pre-flight failed at 1900: ${sim1}`);

  console.log("[loop3] waiting 120s — position must stay active at price 1900");
  await sleep(120_000);
  let pos = await vaultRead.positions(positionId);
  console.log(`[loop3] after 1900: active=${pos.active} (expect true)`);
  dep.loop = {
    openPositionTx: openTx.hash,
    positionId: Number(positionId),
    setPrice1900Tx: p1.hash,
    preflightSimAt1900: sim1,
    stillActiveAt1900: pos.active,
  };
  writeFileSync(path.join(ROOT, "deployments-omni-v3.json"), JSON.stringify(dep, null, 2));
  if (!pos.active) throw new Error("FALSE TRIGGER at price 1900");

  // 3) Crash to 1600: simulation must succeed, then wait for the real delivery
  const p2 = await feed.setPrice(1600n);
  console.log(`[loop3] setPrice(1600) tx=${p2.hash}`);
  await p2.wait();
  const sim2 = await simulate("1600");
  dep.loop.setPrice1600Tx = p2.hash;
  dep.loop.preflightSimAt1600 = sim2;
  writeFileSync(path.join(ROOT, "deployments-omni-v3.json"), JSON.stringify(dep, null, 2));
  if (sim2 !== "success") throw new Error(`pre-flight failed at 1600: ${sim2}`);

  const trigTopic = ethers.id("ProtectionTriggered(uint256,uint256,uint256)");
  const execTopic = ethers.id("ProtectionExecuted(uint256,address,uint256,uint256)");
  const trackedTopic = ethers.id("PositionTracked(uint256,address,uint256)");

  for (let i = 0; i < 60; i++) {
    await sleep(20_000);
    let trig = [], exec = [], tracked = [];
    try { trig = await lasnaProvider.getLogs({ address: RSC, topics: [trigTopic], fromBlock: lasnaFrom, toBlock: "latest" }); }
    catch (e) { console.log("[loop3] lasna trig poll err:", e.message.slice(0, 80)); }
    try { tracked = await lasnaProvider.getLogs({ address: RSC, topics: [trackedTopic], fromBlock: lasnaFrom, toBlock: "latest" }); }
    catch (e) { console.log("[loop3] lasna tracked poll err:", e.message.slice(0, 80)); }
    try { exec = await logsProvider.getLogs({ address: VAULT, topics: [execTopic], fromBlock: baseFrom, toBlock: "latest" }); }
    catch (e) { console.log("[loop3] base exec poll err:", e.message.slice(0, 80)); }
    pos = await vaultRead.positions(positionId).catch(() => pos);
    const rscBal = await lasnaProvider.getBalance(RSC).catch(() => -1n);
    console.log(`[loop3] poll ${i}: tracked=${tracked.length} triggered=${trig.length} executed=${exec.length} active=${pos.active} rscBal=${rscBal >= 0n ? ethers.formatEther(rscBal) : "?"}`);
    if (exec.length > 0) {
      dep.loop.positionTrackedTx = tracked.length ? tracked[0].transactionHash : null;
      dep.loop.reactiveTxLasna = trig.length ? trig[0].transactionHash : null;
      dep.loop.callbackTxBase = exec[0].transactionHash;
      dep.loop.protectionExecutedBlock = exec[0].blockNumber;
      dep.loop.closedAt1600 = !pos.active;
      writeFileSync(path.join(ROOT, "deployments-omni-v3.json"), JSON.stringify(dep, null, 2));
      console.log("[loop3] LOOP PROVEN ✅", JSON.stringify(dep.loop, null, 2));
      return;
    }
  }
  dep.loop.timeout = "no ProtectionExecuted within ~20 min of the crash tx (pre-flight sims passed)";
  writeFileSync(path.join(ROOT, "deployments-omni-v3.json"), JSON.stringify(dep, null, 2));
  console.log("[loop3] TIMEOUT — loop not proven in window");
}

main().catch((e) => {
  console.error("[loop3] ERROR", e.message);
  process.exit(1);
});
