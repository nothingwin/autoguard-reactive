// Compile v2 (Omni stack) contracts with solc-js -> build/<Name>.json { abi, bytecode }
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import solc from "solc";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const FILES = [
  "src2/AutoGuardReactiveV2.sol",
  "src2/GuardedVaultV2.sol",
  "lib-omni/src/interfaces/IReactive.sol",
  "lib-omni/src/interfaces/ISubscriptionService.sol",
  "lib-omni/src/interfaces/ISystemContract.sol",
  "lib-omni/src/interfaces/IPayable.sol",
  "lib-omni/src/interfaces/IPayer.sol",
  "lib-omni/src/base/AbstractReactive.sol",
  "lib-omni/src/base/AbstractCallback.sol",
  "lib-omni/src/base/AbstractPayer.sol",
];
const NAMES = ["AutoGuardReactiveV2", "GuardedVaultV2"];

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
  AutoGuardReactiveV2: "src2/AutoGuardReactiveV2.sol",
  GuardedVaultV2: "src2/GuardedVaultV2.sol",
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
