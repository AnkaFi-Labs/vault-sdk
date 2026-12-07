# AnkaFi Vault SDK

Interface definition for the **[AnkaFi](https://ankafi.xyz) vault program** on Solana, built by AnkaFi Labs. In an AnkaFi vault, depositors put in money and a leader trades it on Phoenix Eternal perps. The rules are enforced on chain. The leader can only withdraw their own share and fee, depositors can exit pro-rata at any time (even with positions open), and no role can block withdrawals.

> **Status:** this repository currently contains the IDL. Ready-made TypeScript and Rust clients are coming soon. Until then, you can generate a client from the IDL yourself (see [Generating a client](#generating-a-client)).

| | |
|---|---|
| Website | [ankafi.xyz](https://ankafi.xyz) |
| Program ID (mainnet) | `CPDYNvcbsMCvsaoqVMsEq1VafcHM2nF6NPqfpQzWmsT3` |
| Framework | [Pinocchio](https://github.com/anza-xyz/pinocchio) 0.9 (no Anchor) |
| IDL format | [Codama](https://github.com/codama-idl/codama) (`rootNode`, standard `codama` 1.x) |
| Version | 0.1.0 |

## Contents

```
idl/
  phoenix_vault.json   Codama IDL: accounts, instructions, PDAs, types, errors
  events.json          event log format (see "Events" below)
generator/
  build-idl.mjs        source of the IDL (regenerate with `npm run build`)
clients/js/            planned: TypeScript client (npm package)
clients/rust/          planned: Rust client (crate)
```

The IDL file and the program's internal name are `phoenix_vault` / `phoenixVault`. That name is part of the on-chain program's interface, so generated code uses it (for example `PHOENIX_VAULT_PROGRAM_ADDRESS`).

The program is written with Pinocchio, so no framework generates an IDL from the code. `generator/build-idl.mjs` describes the interface by hand and builds `idl/phoenix_vault.json` from it. The build fails if any account layout's byte size differs from the program's.

## Generating a client

**TypeScript (`@solana/kit`)**

```bash
npm i -D codama @codama/renderers-js
```

```js
// codama.mjs
import { readFileSync } from "node:fs";
import { createFromJson } from "codama";
import { renderVisitor } from "@codama/renderers-js";

const codama = createFromJson(readFileSync("idl/phoenix_vault.json", "utf8"));
await codama.accept(renderVisitor("clients/js"));
```

You get typed account decoders (`fetchVault`, `getDepositorDecoder`, …), PDA helpers (`findVaultPda`, `findTradingTraderPda`, …), instruction builders (`getDepositInstruction`, …) and error helpers.

**Rust**: the same approach works with `@codama/renderers-rust`.

## Conventions

- **Instruction data**: 1-byte tag (the `discriminator` argument), then the fields in order, little-endian. Variable lists such as `assetIds` are a `u8` count followed by that many `u32`s.
- **Accounts**: an 8-byte header (`kind u8`, `version u8` = 1, 6 zero bytes), then a `#[repr(C)]` body. `u128` values are stored as 16 little-endian bytes. Depositor and WithdrawRequest have the same size (168 bytes), so filter by the `kind` byte at offset 0 when calling `getProgramAccounts`.
- **Amounts** are in quote lots of the Phoenix collateral mint (pUSD, 1e-6 USD). Rates are in basis points (`*Bps`), durations in seconds (`*Secs`).

### Accounts

| Account | kind | Size | PDA seeds |
|---|---|---|---|
| `PlatformConfig` | 1 | 256 | `["platform"]` |
| `Vault` | 2 | 648 | `["vault", leader, vault_id (u64 LE)]` |
| `Depositor` | 3 | 168 | `["depositor", vault, owner]` |
| `WithdrawRequest` | 4 | 168 | `["wreq", vault, owner, nonce (u64 LE)]` |

Other addresses a vault uses:

| Address | Derivation |
|---|---|
| Vault authority | `["authority", vault]` in this program |
| Buffer | Associated token account of the vault authority for the canonical mint |
| Trading trader | Phoenix PDA `["trader", authority, [0, 0]]` |
| Reserve trader | Phoenix PDA `["trader", authority, [0, 1]]` |

### Instructions

| Tag | Instruction | Who can call it |
|---|---|---|
| 0 | `initializePlatform` | init authority |
| 1 | `updatePlatformConfig` | admin |
| 2 | `createVault` | leader |
| 3 | `deposit` | anyone |
| 4 | `sweepBufferToPhoenix` | anyone (crank) |
| 5 | `leaderPlaceIoc` | leader |
| 6 | `leaderCancelAll` | leader |
| 7 | `leaderPing` | leader |
| 8 | `requestWithdraw` | holder |
| 9 | `processWithdraw` | anyone (leader only during its unwind window for Path B) |
| 10 | `phoenixWithdrawBatch` | anyone |
| 11 | `syncReserve` | anyone |
| 12 | `claimWithdraw` | holder |
| 13 | `leaderRequestFee` | leader |
| 14 | `leaderExit` | leader |
| 15 | `closeUnwind` | anyone |
| 16 | `finalizeClose` | anyone |
| 17 | `claimClosed` | holder |
| 19 | `closeInactive` | anyone, if the leader has been inactive |
| 20 | `closeDrawdown` | anyone, if the drawdown limit is breached |
| 21 | `closeMarketClosed` | anyone, if a held market is closed |
| 22 | `proposeParams` | leader |
| 23 | `applyParams` | leader |
| 24 / 25 | `pauseDeposits` / `unpauseDeposits` | guardian or leader |
| 26 | `closeRequest` | holder |
| 27 | `collectPlatformFee` | anyone (crank) |
| 28 | `claimPlatformFee` | anyone |
| 29 | `updateHighWaterMark` | anyone (crank) |
| 30 | `repairReserve` | anyone |

Tag 18 is unused.

### The Phoenix account block

Every instruction that touches Phoenix expects this block right after its own accounts. In the IDL these are named accounts with mainnet addresses as defaults:

```
phoenixProgram, phoenixLogAuthority, phoenixGlobalConfig (w), phoenixPerpAssetMap (w), phoenixGlobalVault (w),
phoenixWithdrawQueue (w), hawkeyeProgram, phoenixTokenProgram, canonicalMint, phoenixGti (w), phoenixAtb (w)
```

`gtiCount` / `atbCount` in the instruction data give the number of GTI / ATB arena accounts. The IDL fixes both at 1, which is the current Phoenix mainnet layout. Instructions that trade or reduce positions then take `(orderbook, spline)` pairs as remaining accounts (`marketAccounts`).

`assetIds` must list **every** market the vault holds a position in. The program checks the list against Phoenix's own position count, so a position cannot be hidden.

## Events

Events are emitted with `sol_log_data`, not in Anchor's event format, so they are described separately in [`idl/events.json`](idl/events.json). In transaction logs:

```
Program data: <base64 [0xE5, tag]> <base64 field 1> <base64 field 2> ...
```

Each field is its own segment. Integers are little-endian and pubkeys are 32 raw bytes. Two events carry a key other than the vault: `ClosingStarted` carries the **leader** and `ReserveSynced` carries the **vault authority**.

## Errors

Custom errors start at `6000` (`InvalidAccount`) and are listed in the IDL under `program.errors`. Standard Solana `ProgramError`s (`NotEnoughAccountKeys`, …) can also be returned.

## Regenerating the IDL

```bash
cd generator
npm install
npm run build   # writes ../idl/phoenix_vault.json
```

Edit `build-idl.mjs` whenever the program's accounts, instructions or errors change.

## Security

The program has **not** had an independent audit. Use at your own risk.
