# DoraHacks BUIDL submission — copy-paste content (SIAP — loop terbukti 3 Des 2026)
Hackathon: Reactive Omni Buildathon (https://dorahacks.io/hackathon/reactive-omni-buildathon/detail)
Track: **Set It and Forget It**
Deadline: **6 Des 2026, 03:00 WIB** (5 Des 20:00 UTC)

---

## Project name
AutoGuard — Reactive Stop-Loss You Set and Forget

## One-liner / tagline
Deposit, pick a stop price, walk away: a Reactive Smart Contract watches the market around the clock and closes your position on-chain when the stop is hit — no bots, no babysitting.

## Description (long form)

**Problem.** DeFi positions need babysitting. Prices move while users sleep, and manual stop-watching fails exactly when it matters. Keeper bots fix the watching but reintroduce trust: a server that must stay up, hold keys, and be believed.

**Solution.** AutoGuard puts the watcher on-chain with Reactive Smart Contracts (Omni stack, reactive-lib-omni, system contract 0x8888888888888888888888888888888888888888):

1. **GuardedVaultV3 (Base Sepolia)** holds user positions. `openPosition(entryPrice, stopPrice)` records the deposit and emits `PositionOpened`.
2. **AutoGuardReactive (Reactive Lasna)** subscribes to `PositionOpened` and to the price feed's `PriceUpdated`. It keeps each position's stop in its own state and evaluates every price move. When price ≤ stop, it requests a callback via `requestCallbackV_1_0`.
3. Reactive Network delivers the callback to `GuardedVaultV3.executeProtection()` via the Base Sepolia callback proxy (0x476F44b11F5C942c58f4c8E3d0300E5710743585). The vault re-verifies the live price against the stop, closes the position, and refunds the owner — automatically, on-chain.

**Safety.** The callback entry point is restricted to the official callback proxy (`onlyServiceProvider`) and to our reactive contract's address, which the network injects into the payload's first argument (`onlyCallbackSender`). The vault re-checks the breach condition inside the callback, so neither a stranger nor a spurious callback can close a healthy position — pre-flight simulation of the exact callback calldata at a non-breaching price reverts with "price above stop". Users can also close manually at any time.

**Proof.** The full loop was executed live on testnet (machine-readable record in repo `deployments-omni-v3.json`): position opened at price 2000 with stop 1700; a dip to 1900 correctly did nothing; a crash to 1600 produced a reactive transaction on Lasna and, within ~20 seconds, a callback transaction on Base Sepolia that closed the position and refunded the full 0.005 ETH to the owner. A mock price feed stands in for an oracle so the loop is reproducible; swapping in Chainlink is a one-address change.

**Development honesty.** Our first build on the legacy Reactive stack deployed and subscribed cleanly but saw no event delivery in ~45 minutes, so we pivoted to the current Omni stack. Our first Omni callback then failed on a wrong feed method name — diagnosed from the on-chain CallbackFailure record, fixed, and pre-flight simulated before the successful run. Both dead ends are documented in the repo.

**Why it matters.** Stop-loss is the most universal "set it and forget it" automation in DeFi. AutoGuard shows it can be done with zero off-chain infrastructure: the contract is the keeper.

## Tags / categories
Reactive Smart Contracts, Automation, DeFi, Stop-Loss, Base Sepolia, Solidity

## Links
- GitHub repo: https://github.com/nothingwin/autoguard-reactive _(repo lokal ter-commit (branch `main`, remote + SSH sudah dikonfigurasi & terverifikasi); menunggu pembuatan repo kosong di github.com/new lalu `git push -u origin main` — lihat CHECKLIST-SUBMIT.md)_
- Demo video: _(upload <3 mnt, isi URL-nya di sini)_

## Team
Solo — nothingwin (DoraHacks: hacker3df4e1e)

## Contract addresses
- MockPriceFeed (Base Sepolia): 0xE4F086C04310079f08302dCAc7c786f3132aFF9F
- GuardedVaultV3 (Base Sepolia): 0x254F0501513aDfB011901253F1e863Df1A9cfB00
- AutoGuardReactive (Reactive Lasna): 0x2d11831d83B358142Db4aa9098108BB24454eA41
- System contract (Lasna): 0x8888888888888888888888888888888888888888
- Callback proxy (Base Sepolia): 0x476F44b11F5C942c58f4c8E3d0300E5710743585

## Full-loop transaction hashes
- Open position (Base): 0xb1dc616462e171062db4f5df5203934e2b394b992f805ea464a1bac0fbb5bc3f
- PositionTracked — reactive tx (Lasna): 0x202553dea030c1f30e4c72fcd2168a9ee83e78133556e68562fe00da54bb0e76
- Price dip to 1900, no trigger (Base): 0xa25611820b0f1ba102eacbf0f2cfae3ae5417f869d5942f274a95595a4adc6fd
- Price crash to 1600 (Base): 0x3d9c2f8105069beeb3d76da64fee063536b7c85f2b025fefc769b0644e2ca535
- ProtectionTriggered — reactive tx (Lasna): 0xe7c7fa1fb94f49478583514ff9fb9765212810a6aa9b1ba64f9c25ec8e27eae0
- Callback + ProtectionExecuted, 0.005 ETH refunded (Base): 0x54ca181476abf6304df526f35893cefc351a8a08deed72eff596809df0d21757

## Deployment transactions
- AutoGuardReactive deploy (Lasna): 0x1150911f2af496e2d64130bf6019a0a37f03648d5bf1a05347db38f1ef78d910
- GuardedVaultV3 deploy (Base): 0x60692b876508f39119574e971384a77b0c0cdd1a76881f805758c65974e823f5
- MockPriceFeed deploy (Base): 0x75ecc7c4913423ebf998245725a797cc3c5ea7307548696f782896e9a6e0b19c
