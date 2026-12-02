// Deploy AutoGuard v2 (Omni stack):
//   Reactive Lasna (5318007): AutoGuardReactiveV2 (funded 2 lREACT, subscribes to PriceUpdated in ctor)
//   Base Sepolia (84532): GuardedVaultV2 (new callback proxy 0x476F…3585, authorizes the RSC)
//   Wiring: proxy.depositTo(vault) + direct float, then RSC.setVault(vault) (subscribes PositionOpened)
// Reuses the already-deployed MockPriceFeed on Base Sepolia.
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
const FEED = "0xE4F086C04310079f08302dCAc7c786f3132aFF9F"; // MockPriceFeed, deployed in v1 step

const artifact = (n) => JSON.parse(readFileSync(path.join(ROOT, "build", `${n}.json`), "utf8"));

async function deploy(signer, name, args, value = 0n) {
  const a = artifact(name);
  const factory = new ethers.ContractFactory(a.abi, a.bytecode, signer);
  const c = await factory.deploy(...args, value ? { value } : {});
  const tx = c.deploymentTransaction();
  console.log(`[deploy2] ${name} tx=${tx.hash}`);
  await c.waitForDeployment();
  const addr = await c.getAddress();
  console.log(`[deploy2] ${name} at ${addr}`);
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
  console.log(`[deploy2] base=${ethers.formatEther(bb)} ETH lasna=${ethers.formatEther(lb)} lREACT`);
  if (bb < ethers.parseEther("0.024")) throw new Error("Base Sepolia balance too low for v2 funding plan");
  if (lb < ethers.parseEther("2.05")) throw new Error("Lasna balance too low — faucet first");

  const openedTopic = ethers.id("PositionOpened(address,uint256,uint256,uint256)");
  const priceTopic = ethers.id("PriceUpdated(uint256)");
  console.log(`[deploy2] openedTopic=${openedTopic}`);
  console.log(`[deploy2] priceTopic=${priceTopic}`);

  // 1) RSC on Lasna, funded 2 lREACT; subscribes to PriceUpdated in constructor
  const rsc = await deploy(lasnaSigner, "AutoGuardReactiveV2", [FEED, openedTopic, priceTopic], ethers.parseEther("2"));

  // 2) Vault on Base Sepolia, authorizing the RSC + new proxy
  const vault = await deploy(baseSigner, "GuardedVaultV2", [CALLBACK_PROXY_BASE_NEW, rsc.address, FEED]);

  // 3) Fund the vault's callback reserves via the proxy (new economy: recipient is billed)
  const proxy = new ethers.Contract(
    CALLBACK_PROXY_BASE_NEW,
    ["function depositTo(address) payable", "function reserves(address) view returns (uint256)", "function debt(address) view returns (uint256)"],
    baseSigner
  );
  const depTx = await proxy.depositTo(vault.address, { value: ethers.parseEther("0.01") });
  console.log(`[deploy2] depositTo(vault) tx=${depTx.hash}`);
  await depTx.wait();
  const floatTx = await baseSigner.sendTransaction({ to: vault.address, value: ethers.parseEther("0.005") });
  console.log(`[deploy2] float->vault tx=${floatTx.hash}`);
  await floatTx.wait();
  console.log(`[deploy2] vault reserves=${ethers.formatEther(await proxy.reserves(vault.address))} debt=${ethers.formatEther(await proxy.debt(vault.address))}`);

  // 4) Wire the vault into the RSC (subscribes to PositionOpened)
  const rscC = new ethers.Contract(rsc.address, artifact("AutoGuardReactiveV2").abi, lasnaSigner);
  const setTx = await rscC.setVault(vault.address);
  console.log(`[deploy2] setVault tx=${setTx.hash}`);
  await setTx.wait();
  console.log(`[deploy2] rsc.vault()=${await rscC.vault()}`);

  const out = {
    stack: "Omni (reactive-lib-omni, system contract 0x8888…)",
    systemContract: SYSTEM_NEW,
    callbackProxyBaseSepolia: CALLBACK_PROXY_BASE_NEW,
    feed: FEED,
    rsc: { address: rsc.address, tx: rsc.tx, chain: "Reactive Lasna", funded: "2 lREACT" },
    vault: { address: vault.address, tx: vault.tx, chain: "Base Sepolia" },
    funding: { depositToTx: depTx.hash, depositToAmount: "0.01 ETH", floatTx: floatTx.hash, floatAmount: "0.005 ETH" },
    setVaultTx: setTx.hash,
    loop: {},
  };
  writeFileSync(path.join(ROOT, "deployments-omni.json"), JSON.stringify(out, null, 2));
  console.log("[deploy2] wrote deployments-omni.json");
}

main().catch((e) => {
  console.error("[deploy2] ERROR", e.message);
  process.exit(1);
});
