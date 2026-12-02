// Compile GuardedVaultV3 (Omni stack, fixed feed interface) -> build/GuardedVaultV3.json
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import solc from "solc";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const FILES = [
  "src3/GuardedVaultV3.sol",
  "lib-omni/src/interfaces/IPayable.sol",
  "lib-omni/src/interfaces/IPayer.sol",
  "lib-omni/src/base/AbstractCallback.sol",
  "lib-omni/src/base/AbstractPayer.sol",
];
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
const c = out.contracts["src3/GuardedVaultV3.sol"]["GuardedVaultV3"];
writeFileSync(
  path.join(ROOT, "build", "GuardedVaultV3.json"),
  JSON.stringify({ abi: c.abi, bytecode: "0x" + c.evm.bytecode.object }, null, 2)
);
console.log(`compiled GuardedVaultV3: bytecode ${c.evm.bytecode.object.length / 2} bytes`);
console.log("solc version:", solc.version());
