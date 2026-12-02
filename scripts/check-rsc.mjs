import { ethers } from "ethers";
const lasna = new ethers.JsonRpcProvider("https://lasna-rpc.rnk.dev/", 5318007);
const RSC = "0xE4F086C04310079f08302dCAc7c786f3132aFF9F";
const SYS = "0x0000000000000000000000000000000000fffFfF";
const sys = new ethers.Contract(SYS, ["function debt(address) view returns (uint256)"], lasna);
const bal = await lasna.getBalance(RSC);
const debt = await sys.debt(RSC).catch(e => "ERR " + e.message.slice(0, 60));
console.log("RSC balance:", ethers.formatEther(bal), "lREACT | debt:", debt === "ERR" ? debt : ethers.formatEther(debt));
const bn = await lasna.getBlockNumber();
console.log("lasna block:", bn);
const trigTopic = ethers.id("ProtectionTriggered(uint256,uint256,uint256)");
const trackedTopic = ethers.id("PositionTracked(uint256,uint256)");
for (const [name, topic] of [["ProtectionTriggered", trigTopic], ["PositionTracked", trackedTopic]]) {
  const logs = await lasna.getLogs({ address: RSC, fromBlock: bn - 20000, topics: [topic] }).catch(e => "ERR " + e.message.slice(0, 80));
  console.log(name + ":", Array.isArray(logs) ? logs.map(l => l.transactionHash) : logs);
}
