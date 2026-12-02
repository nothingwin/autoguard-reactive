import { ethers } from "ethers";
const base = new ethers.JsonRpcProvider("https://sepolia.base.org", 84532);
for (const [label, hash] of [
  ["openPosition", "0x440a7aaa808c936bc71f8bae2b204d3c481d96d9dfad42da0e4d75a2b203cdce"],
  ["setPrice1600", "0xaa221fda00ed1828d0aa23e1aeee9fc2840ae05580d9aa9a234dabf0f3826d0c"],
]) {
  const rc = await base.getTransactionReceipt(hash);
  console.log(label, "block", rc.blockNumber, "logs:");
  for (const l of rc.logs) console.log("  from", l.address, "topic0", l.topics[0], "topic1", l.topics[1] ?? "-");
}
console.log("expected openedTopic:", ethers.id("PositionOpened(uint256,address,uint256,uint256,uint256)"));
console.log("expected priceTopic: ", ethers.id("PriceUpdated(uint256)"));
