// Deploy AutoGuard v3 (Omni stack, fixed vault):
//   Reactive Lasna: fresh AutoGuardReactiveV2 artifact instance (old one is one-shot-wired
//     to the broken v2 vault), funded with up to 1.2 lREACT depending on balance.
//   Base Sepolia: GuardedVaultV3 (feed interface fixed to price()).
//   Wiring: proxy.depositTo(vault) 0.01 + float 0.005, then RSC.setVault(vault).
// Signing: airdrop-engine wallet-ops mainSigner() — vault decrypted in memory only.
import { readFileSync, writeFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { ethers } from "ethers";
import { mainSigner, BOS_ADDRESS } from "../../../airdrop-engine/src/wallet-ops.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE_RPC = "https://sepolia.base.org";
const LASNA_RPC = "https://lasna-rpc.rnk.dev/";
const CALLBACK_PROXY_BASE_NEW = "0x476F44b11F5C942c58f4c8E3d0300E5710743585";
const SYSTEM_NEW = "0x8888888888888888888888888888888888888888";
const FEED = "0xE4F086C04310079f08302dCAc7c786f3132aFF9F";

const artifact = (n) => JSON.parse(readFileSync(path.join(ROOT, "build", `${n}.json`), "utf8"));

async function deploy(signer, name, args, value = 0n) {
  const a = artifact(name);
  const factory = new ethers.ContractFactory(a.abi, a.bytecode, signer);
  const c = await factory.deploy(...args, value ? { value } : {});
  const tx = c.deploymentTransaction();
  console.log(`[deploy3] ${name} tx=${tx.hash}`);
  await c.waitForDeployment();
  const addr = await c.getAddress();
  console.log(`[deploy3] ${name} at ${addr}`);
  return { contract: c, address: addr, tx: tx.hash };
}

async function main() {
  const baseProvider = new ethers.JsonRpcProvider(BASE_RPC, 84532);
  const lasnaProvider = new ethers.JsonRpcProvider(LASNA_RPC, 5318007);
  const baseSigner = mainSigner().connect(baseProvider);
  const lasnaSigner = mainSigner().connect(lasnaProvider);
  if (baseSigner.address.toLowerCase() !== BOS_ADDRESS.toLowerCase()) throw new Error("signer mismatch");

  const [bb, lb] = await Promise.all([
    baseProvider.getBalance(baseSigner.address),
    lasnaProvider.getBalance(lasnaSigner.address),
  ]);
  console.log(`[deploy3] base=${ethers.formatEther(bb)} ETH lasna=${ethers.formatEther(lb)} lREACT`);
  if (bb < ethers.parseEther("0.02")) throw new Error("Base Sepolia balance too low — bridge first");
  if (lb < ethers.parseEther("0.95")) throw new Error("Lasna balance too low — faucet first");
  // Deploy gas on Lasna costs ~0.16 lREACT on top of the funding value (learned from
  // the first deploy3 attempt: value 0.961 + gas 0.163 > balance 1.061 -> INSUFFICIENT_FUNDS).
  // 0.8 lREACT funding is ~17x the observed per-reaction charge (~0.046), plenty for the demo.
  const rscFund = ethers.parseEther("0.8");
  console.log(`[deploy3] RSC funding: ${ethers.formatEther(rscFund)} lREACT`);

  const openedTopic = ethers.id("PositionOpened(address,uint256,uint256,uint256)");
  const priceTopic = ethers.id("PriceUpdated(uint256)");

  // 1) Fresh RSC on Lasna (same artifact as v2; code was never the problem)
  const rsc = await deploy(lasnaSigner, "AutoGuardReactiveV2", [FEED, openedTopic, priceTopic], rscFund);

  // 2) Fixed vault on Base Sepolia
  const vault = await deploy(baseSigner, "GuardedVaultV3", [CALLBACK_PROXY_BASE_NEW, rsc.address, FEED]);

  // 3) Fund callback reserves + refund float
  const proxy = new ethers.Contract(
    CALLBACK_PROXY_BASE_NEW,
    ["function depositTo(address) payable", "function reserves(address) view returns (uint256)", "function debt(address) view returns (uint256)"],
    baseSigner
  );
  const depTx = await proxy.depositTo(vault.address, { value: ethers.parseEther("0.01") });
  console.log(`[deploy3] depositTo(vault) tx=${depTx.hash}`);
  await depTx.wait();
  const floatTx = await baseSigner.sendTransaction({ to: vault.address, value: ethers.parseEther("0.005") });
  console.log(`[deploy3] float->vault tx=${floatTx.hash}`);
  await floatTx.wait();
  console.log(`[deploy3] vault reserves=${ethers.formatEther(await proxy.reserves(vault.address))} debt=${ethers.formatEther(await proxy.debt(vault.address))}`);

  // 4) Wire vault into RSC
  const rscC = new ethers.Contract(rsc.address, artifact("AutoGuardReactiveV2").abi, lasnaSigner);
  const setTx = await rscC.setVault(vault.address);
  console.log(`[deploy3] setVault tx=${setTx.hash}`);
  await setTx.wait();
  console.log(`[deploy3] rsc.vault()=${await rscC.vault()}`);

  const out = {
    stack: "Omni (reactive-lib-omni, system contract 0x8888…)",
    systemContract: SYSTEM_NEW,
    callbackProxyBaseSepolia: CALLBACK_PROXY_BASE_NEW,
    feed: FEED,
    rsc: { address: rsc.address, tx: rsc.tx, chain: "Reactive Lasna", funded: `${ethers.formatEther(rscFund)} lREACT`, artifact: "AutoGuardReactiveV2" },
    vault: { address: vault.address, tx: vault.tx, chain: "Base Sepolia", artifact: "GuardedVaultV3" },
    funding: { depositToTx: depTx.hash, depositToAmount: "0.01 ETH", floatTx: floatTx.hash, floatAmount: "0.005 ETH" },
    setVaultTx: setTx.hash,
    supersedes: "deployments-omni.json (v2 vault had wrong feed method getPrice(); callback failed, see CallbackFailure tx 0x571bc6e578c23e8946760c4a3c9a9d731f37e62fee53dce43281039dfbce9b75)",
    loop: {},
  };
  writeFileSync(path.join(ROOT, "deployments-omni-v3.json"), JSON.stringify(out, null, 2));
  console.log("[deploy3] wrote deployments-omni-v3.json");
}

main().catch((e) => {
  console.error("[deploy3] ERROR", e.message);
  process.exit(1);
});
