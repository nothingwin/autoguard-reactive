// Compile all contracts with solc-js -> build/<Name>.json { abi, bytecode }
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import solc from "solc";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const FILES = [
  "src/MockPriceFeed.sol",
  "src/GuardedVault.sol",
  "src/AutoGuardReactive.sol",
  "lib/src/interfaces/IReactive.sol",
  "lib/src/interfaces/ISubscriptionService.sol",
  "lib/src/interfaces/ISystemContract.sol",
  "lib/src/interfaces/IPayable.sol",
  "lib/src/interfaces/IPayer.sol",
  "lib/src/abstract-base/AbstractReactive.sol",
  "lib/src/abstract-base/AbstractCallback.sol",
  "lib/src/abstract-base/AbstractPayer.sol",
];
const NAMES = ["MockPriceFeed", "GuardedVault", "AutoGuardReactive"];

const sources = {};
for (const f of FILES) sources[f] = { content: readFileSync(path.join(ROOT, f), "utf8") };

const input = {
  language: "Solidity",
  sources,
  settings: {
    optimizer: { enabled: true, runs: 200 },
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
  },
};

const out = JSON.parse(solc.compile(JSON.stringify(input)));
const errors = (out.errors || []).filter((e) => e.severity === "error");
if (errors.length) {
  for (const e of errors) console.error(e.formattedMessage);
  process.exit(1);
}
for (const e of out.errors || []) if (e.severity === "warning") console.warn("[warn]", e.message);

mkdirSync(path.join(ROOT, "build"), { recursive: true });
const fileOf = {
  MockPriceFeed: "src/MockPriceFeed.sol",
  GuardedVault: "src/GuardedVault.sol",
  AutoGuardReactive: "src/AutoGuardReactive.sol",
};
for (const n of NAMES) {
  const c = out.contracts[fileOf[n]][n];
  writeFileSync(
    path.join(ROOT, "build", `${n}.json`),
    JSON.stringify({ abi: c.abi, bytecode: "0x" + c.evm.bytecode.object }, null, 2)
  );
  console.log(`compiled ${n}: bytecode ${c.evm.bytecode.object.length / 2} bytes`);
}
console.log("solc version:", solc.version());
