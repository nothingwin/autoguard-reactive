import { ethers } from "ethers";
const lasna = new ethers.JsonRpcProvider("https://lasna-rpc.rnk.dev/", 5318007);
const rc = await lasna.getTransactionReceipt("0x9fa2abdb6aa49ca3626bada8586dcca8eaa4a80f945ac207d336b63cdd8014af");
console.log("RSC deploy block:", rc.blockNumber, "status:", rc.status, "logs:", rc.logs.length);
for (const l of rc.logs) console.log("  log from", l.address, "topic0", l.topics[0]);
