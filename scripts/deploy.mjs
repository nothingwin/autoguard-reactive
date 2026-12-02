// Deploy AutoGuard stack:
//   Base Sepolia (84532): MockPriceFeed -> GuardedVault (funded float)
//   Reactive Lasna (5318007): AutoGuardReactive (funded with lREACT, subscribes in ctor)
// Signing: airdrop-engine wallet-ops mainSigner() — vault decrypted in memory only.
import { readFileSync, writeFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { ethers } from "ethers";
import { mainSigner, BOS_ADDRESS } from "../../../airdrop-engine/src/wallet-ops.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE_RPC = "https://sepolia.base.org";
const LASNA_RPC = "https://lasna-rpc.rnk.dev/";
const CALLBACK_PROXY_BASE = "0xa6eA49Ed671B8a4dfCDd34E36b7a75Ac79B8A5a6";
const INITIAL_PRICE = 2000n;

const artifact = (n) => JSON.parse(readFileSync(path.join(ROOT, "build", `${n}.json`), "utf8"));

async function deploy(signer, name, args, value = 0n) {
  const a = artifact(name);
  const factory = new ethers.ContractFactory(a.abi, a.bytecode, signer);
  const c = await factory.deploy(...args, value ? { value } : {});
  const tx = c.deploymentTransaction();
  console.log(`[deploy] ${name} tx=${tx.hash}`);
  await c.waitForDeployment();
  const addr = await c.getAddress();
  console.log(`[deploy] ${name} at ${addr}`);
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
  console.log(`[deploy] base=${ethers.formatEther(bb)} ETH lasna=${ethers.formatEther(lb)} lREACT`);
  if (bb < ethers.parseEther("0.03")) throw new Error("Base Sepolia balance too low — bridge first");
  if (lb < ethers.parseEther("2")) throw new Error("Lasna balance too low — faucet first");

  // 1) Price feed on Base Sepolia, initial price 2000
  const feed = await deploy(baseSigner, "MockPriceFeed", [INITIAL_PRICE]);

  // 2) Vault on Base Sepolia + 0.02 ETH float for callback fees
  const vault = await deploy(
    baseSigner,
    "GuardedVault",
    [CALLBACK_PROXY_BASE, feed.address],
    ethers.parseEther("0.02")
  );

  // 3) Reactive contract on Lasna, funded 2 lREACT; subscribes in constructor
  const priceTopic = ethers.id("PriceUpdated(uint256)");
  const openedTopic = ethers.id("PositionOpened(uint256,address,uint256,uint256,uint256)");
  console.log(`[deploy] priceTopic=${priceTopic}`);
  console.log(`[deploy] openedTopic=${openedTopic}`);
  const rsc = await deploy(
    lasnaSigner,
    "AutoGuardReactive",
    [feed.address, vault.address, priceTopic, openedTopic],
    ethers.parseEther("2")
  );

  const out = {
    project: "AutoGuard",
    buildathon: "Reactive Omni Buildathon (DoraHacks)",
    track: "Set It and Forget It",
    deployer: baseSigner.address,
    networks: {
      baseSepolia: { chainId: 84532, rpc: BASE_RPC, explorer: "https://sepolia.basescan.org" },
      reactiveLasna: { chainId: 5318007, rpc: LASNA_RPC, explorer: "https://lasna.reactscan.net" },
    },
    contracts: {
      MockPriceFeed: { address: feed.address, tx: feed.tx, chain: "Base Sepolia" },
      GuardedVault: { address: vault.address, tx: vault.tx, chain: "Base Sepolia", callbackProxy: CALLBACK_PROXY_BASE },
      AutoGuardReactive: { address: rsc.address, tx: rsc.tx, chain: "Reactive Lasna" },
    },
    funding: {},
    loop: {},
  };
  writeFileSync(path.join(ROOT, "deployments.json"), JSON.stringify(out, null, 2));
  console.log("[deploy] wrote deployments.json");
}

main().catch((e) => {
  console.error("[deploy] ERROR", e.message);
  process.exit(1);
});
