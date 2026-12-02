# AutoGuard — Set-and-Forget Stop-Loss, Powered by Reactive Smart Contracts

**Reactive Omni Buildathon · Track: Set It and Forget It**
Builder: nothingwin (DoraHacks: hacker3df4e1e) — solo

## The problem

Every DeFi user knows the ritual: open a position, then babysit it. Prices move
while you sleep, and the "I'll check every hour" strategy fails exactly when it
matters. Keeper bots solve this but reintroduce trust — a server that must stay
online, hold keys, and be believed.

## The solution

AutoGuard moves the babysitter **on-chain**. A user deposits ETH into a
position on Base Sepolia and picks a stop price. From that moment they can
walk away:

1. `GuardedVaultV3` (Base Sepolia) holds the position and emits
   `PositionOpened(owner, positionId, entryPrice, stopPrice)`.
2. `AutoGuardReactive` (Reactive Lasna) is subscribed to that event and to
   every `PriceUpdated` from the price feed. It learns each position's stop
   and watches the market — no server, no cron job, no keys online.
3. When the price falls to a stop, the reactive contract requests a callback
   via the Reactive system contract (`requestCallbackV_1_0`). Reactive Network
   delivers it to `GuardedVaultV3.executeProtection()` through the Base
   Sepolia callback proxy. The vault re-checks the live price against the
   stop, closes the position, and refunds the owner automatically.

Set it, forget it, and the contract does the watching.

## Architecture (live deployment — Omni stack)

Built on the current **reactive-lib-omni** SDK against the Omni system
contract `0x8888888888888888888888888888888888888888`.

| Contract | Chain | Address | Role |
|---|---|---|---|
| `MockPriceFeed` | Base Sepolia (84532) | `0xE4F086C04310079f08302dCAc7c786f3132aFF9F` | Owner-settable price feed standing in for an oracle; emits `PriceUpdated` |
| `GuardedVaultV3` | Base Sepolia (84532) | `0x254F0501513aDfB011901253F1e863Df1A9cfB00` | Holds user positions; `openPosition` / `withdraw` / `executeProtection` (callback-only) |
| `AutoGuardReactiveV2` | Reactive Lasna (5318007) | `0x2d11831d83B358142Db4aa9098108BB24454eA41` | `AbstractReactive` subscribed to `PositionOpened` + `PriceUpdated`; tracks stops and requests callbacks |

Callback proxy (Base Sepolia): `0x476F44b11F5C942c58f4c8E3d0300E5710743585`

Security notes:

- `executeProtection()` can only be called by the official callback proxy
  (`onlyServiceProvider`), and its first payload argument — overwritten by the
  network with the requesting reactive contract's address — must equal our
  reactive contract (`onlyCallbackSender`, from Reactive's `AbstractCallback`).
- The vault re-reads the live price inside the callback and refuses to pay
  out unless the stop is genuinely breached — a spurious or stale callback
  cannot close a healthy position. This was verified in pre-flight simulation:
  at price 1900 (stop 1700) the exact callback calldata reverts with
  `"price above stop"`.
- The reactive contract checks the same condition before requesting a
  callback, and callback costs are covered by the vault's proxy reserves
  (`depositTo`), per the Omni payment model.

## Proof (full loop, on-chain)

Machine-readable record: `deployments-omni-v3.json`. The demo loop, executed
live on 3 Dec 2026 (WIB):

| Step | Tx | Result |
|---|---|---|
| Open position (0.005 ETH, entry 2000, stop 1700) | Base `0xb1dc616462e171062db4f5df5203934e2b394b992f805ea464a1bac0fbb5bc3f` | positionId 1 |
| RSC learns the stop (`PositionTracked`) | Lasna `0x202553dea030c1f30e4c72fcd2168a9ee83e78133556e68562fe00da54bb0e76` | stop 1700 tracked |
| Price dips to 1900 | Base `0xa25611820b0f1ba102eacbf0f2cfae3ae5417f869d5942f274a95595a4adc6fd` | **no trigger** — position stays open |
| Price crashes to 1600 | Base `0x3d9c2f8105069beeb3d76da64fee063536b7c85f2b025fefc769b0644e2ca535` | breach |
| Reactive tx fires (`ProtectionTriggered` + callback request) | Lasna `0xe7c7fa1fb94f49478583514ff9fb9765212810a6aa9b1ba64f9c25ec8e27eae0` | callback requested |
| Callback delivered, position closed + refunded | Base `0x54ca181476abf6304df526f35893cefc351a8a08deed72eff596809df0d21757` | `ProtectionExecuted`: 0.005 ETH refunded to the owner at price 1600 |

The full crash → close sequence completed within ~20 seconds of the price
crash transaction.

Deployment transactions: RSC Lasna `0x1150911f2af496e2d64130bf6019a0a37f03648d5bf1a05347db38f1ef78d910` ·
Vault Base `0x60692b876508f39119574e971384a77b0c0cdd1a76881f805758c65974e823f5` ·
Feed Base `0x75ecc7c4913423ebf998245725a797cc3c5ea7307548696f782896e9a6e0b19c`.
Funding: Reactive faucet on Ethereum Sepolia (0.05 ETH → 5 lREACT,
`0x92b9d9c51e652975ff4d6402a3e3a1706e891b5206a3680208d752ebc3b158cd`); Base
Sepolia ETH via the official L1→L2 bridge (`0x09e934db…`, `0x53f912e2…`).

## Development log (honest version)

- **Legacy stack first.** The first build used the legacy `reactive-lib`
  (system contract `0x0000…fffFfF`). It deployed and subscribed cleanly, but
  origin events were never delivered in a ~45-minute observation window
  (`deployments.json`, "LOOP INCOMPLETE"), so we pivoted to the current Omni
  stack described above.
- **First Omni callback failed — and the chain told us why.** The delivery
  reached the vault but reverted (`CallbackFailure` tx
  `0x571bc6e578c23e8946760c4a3c9a9d731f37e62fee53dce43281039dfbce9b75`): the
  vault called `feed.getPrice()` while `MockPriceFeed` exposes `price()`.
  Fixed in `GuardedVaultV3`; the final run pre-flight-simulates the exact
  callback calldata before triggering (see `scripts/loop3.mjs`).

## Run it yourself

Prerequisites: Node 20+, a wallet funded on Ethereum Sepolia, Base Sepolia,
and Reactive Lasna (see `notes/PLAN.md` for the exact faucet/bridge steps —
Reactive faucet on Ethereum Sepolia pays 100 lREACT per Sepolia ETH; Base
Sepolia ETH via the official L1→L2 bridge).

```bash
npm install
node scripts/compile2.mjs    # RSC (Omni lib) -> build/
node scripts/compile3.mjs    # GuardedVaultV3 -> build/
node scripts/deploy3.mjs     # deploy RSC (Lasna) + vault (Base), fund reserves, wire setVault
node scripts/loop3.mjs       # pre-flight sims + full demo loop, records proof to deployments-omni-v3.json
```

Signing is done programmatically in-memory by the scripts (no private keys in
this repo). Legacy-stack scripts (`compile.mjs`, `deploy.mjs`, `run-loop.mjs`)
are kept for reference.

## What's next

- Swap `MockPriceFeed` for a real oracle (Chainlink on Base) — one address.
- Multi-asset positions (ERC-20 in/out) and trailing stops in the RSC.
- A small UI so non-technical users can set a stop in two clicks — the track's
  "anyone can build it" spirit, taken literally.

## License

MIT (contracts carry SPDX identifiers; the Reactive libraries under `lib/`
and `lib-omni/` are Reactive Network's, UNLICENSED upstream — see their repos).
