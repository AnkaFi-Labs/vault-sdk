// Builds idl/phoenix_vault.json (Codama IDL) from the hand-written description below.
// The program is written with Pinocchio, so there is no macro-generated IDL: this file IS the source of truth for the IDL
// and must be kept in sync with programs/vault/src (state/*.rs, instructions/*.rs, error.rs, lib.rs).
//
//   cd generator && npm install && npm run build
import { writeFileSync } from "node:fs";
import {
  accountNode, argumentValueNode, arrayTypeNode, booleanTypeNode, bytesTypeNode, constantPdaSeedNode, constantPdaSeedNodeFromString,
  definedTypeLinkNode, definedTypeNode, enumEmptyVariantTypeNode, enumTypeNode, errorNode, fieldDiscriminatorNode, fixedCountNode,
  fixedSizeTypeNode, bytesValueNode, instructionAccountNode, instructionArgumentNode, instructionNode, instructionRemainingAccountsNode,
  numberTypeNode, numberValueNode, pdaLinkNode, pdaNode, prefixedCountNode, programNode, publicKeyTypeNode,
  publicKeyValueNode, rootNode, structFieldTypeNode, structTypeNode, variablePdaSeedNode,
} from "codama";

const PROGRAM_ID = "CPDYNvcbsMCvsaoqVMsEq1VafcHM2nF6NPqfpQzWmsT3";
const VERSION = "0.1.0";

// ---- Phoenix Eternal / Hawkeye / SPL (mainnet)
const PHOENIX = "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih";
const ADDR = {
  phoenixProgram: PHOENIX,
  phoenixLogAuthority: "GdxfTLSsdSY37G6fZoYtdGDSfgFnbT2EmRpuePZxWShS",
  phoenixGlobalConfig: "2zskx2iyCvb6Stg7RBZkt1f6MrF4dpYtMG3yMvKwqtUZ",
  phoenixPerpAssetMap: "2nHGAaEw3D5dd4hVueaUNoygkQFmoeKqRQWnSPqSMFUC",
  phoenixGlobalVault: "csZXgw2G58hbiWc9ndxaxrQVYVvqdXgQzYLuznEzHJu",
  phoenixWithdrawQueue: "3c3NTwpg7yW91FxijkHBXwVH1xUifun3Z8TC5eW5Si3K",
  hawkeyeProgram: "RiSeVw3ZjNfsaXPRb4mgaqYaEEt41pNNJoDvVh7pgQj",
  tokenProgram: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  canonicalMint: "PhUsd11YkbjSaWjFncfAAmatntsjx3MgDR9B6g1ks3A",
  phoenixGti: "HCrPXLByGqRh2szQi3gj7oRdRVBNi1gccAyn4CQCT3HK",
  phoenixAtb: "2U32rSzzrQS3eVmGHsnbw5kcqKF3wQXpHGd3hMq5YJok",
};
const SYSTEM_PROGRAM = "11111111111111111111111111111111";
const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";

// ---------------------------------------------------------------- type shorthands
const u8 = numberTypeNode("u8"), u16 = numberTypeNode("u16"), u32 = numberTypeNode("u32"), u64 = numberTypeNode("u64");
const i64 = numberTypeNode("i64"), u128 = numberTypeNode("u128"), pk = publicKeyTypeNode();
const flag = booleanTypeNode(u8); // stored as u8 0/1
const pad = (n) => fixedSizeTypeNode(bytesTypeNode(), n);
const link = (name) => definedTypeLinkNode(name);
const f = (name, type, docs = []) => structFieldTypeNode({ name, type, docs: [].concat(docs) });
const SIZE = { u8: 1, u16: 2, u32: 4, u64: 8, i64: 8, u128: 16 };

// ---------------------------------------------------------------- enums (all stored as u8)
const u8Enum = (name, docs, variants) => definedTypeNode({ name, docs: [docs], type: enumTypeNode(variants.map((v) => enumEmptyVariantTypeNode(v)), { size: u8 }) });
const definedTypes = [
  u8Enum("vaultStatus", "Vault lifecycle.", ["active", "closing", "closed"]),
  u8Enum("closeReason", "Why a vault started closing (0 = not closing).", ["none", "leaderExit", "inactivity", "drawdown", "marketClosed"]),
  u8Enum("requestKind", "What a WithdrawRequest pays out.", ["shares", "leaderFee"]),
  u8Enum("requestState", "WithdrawRequest state machine.", ["requested", "partial", "valued", "claimed"]),
  u8Enum("paramKind", "Vault parameter changeable through propose_params (0 cancels a pending change).",
    ["none", "perfFee", "maxLeverage", "iocBand", "turnover", "lockup", "maxTvlMultiple", "maxOrderNotional", "inactivity", "maxDrawdown"]),
  u8Enum("side", "Order side.", ["bid", "ask"]),
];

// ---------------------------------------------------------------- account layouts
// Every account: 8-byte header (kind u8, version u8, 6 zero bytes) + #[repr(C)] Pod body. u128 values are little-endian 16-byte arrays.
const header = (kind) => [
  structFieldTypeNode({ name: "kind", type: u8, defaultValue: numberValueNode(kind), defaultValueStrategy: "omitted", docs: ["Account kind discriminator."] }),
  structFieldTypeNode({ name: "version", type: u8, defaultValue: numberValueNode(1), defaultValueStrategy: "omitted", docs: ["Layout version (1)."] }),
  structFieldTypeNode({ name: "headerPadding", type: pad(6), defaultValue: bytesValueNode("base16", "000000000000"), defaultValueStrategy: "omitted" }),
];

/** PlatformConfig body: also the raw instruction data of initialize_platform / update_platform_config. */
const platformBody = [
  f("admin", pk, "Ignored on input: set to the signer on init and kept on update."),
  f("guardian", pk, "May pause deposits of any vault (never withdrawals)."),
  f("feeRecipient", pk, "Token owner that receives the platform commission."),
  f("minDeposit", u64, "Floor for a vault's min_deposit (quote lots, 1e-6 USD)."),
  f("maxMarkStalenessSlots", u64),
  f("minSweep", u64),
  f("minNavForDeposit", u64, "Floor for a vault's min_nav_for_deposit."),
  f("keeperReward", u64),
  f("minLockupSecs", i64),
  f("maxLockupSecs", i64),
  f("leaderLockupSecs", i64, "Floor for a vault's leader lockup."),
  f("leaderUnwindWindowSecs", i64, "Ceiling for a vault's leader unwind window."),
  f("sweepIntervalSecs", i64),
  f("timelockSecs", i64, "Floor for a vault's parameter timelock."),
  f("maxLeverageCapBps", u32),
  f("marketWhitelist", arrayTypeNode(u32, fixedCountNode(8)), "Asset ids where vaults may OPEN positions; only the first market_whitelist_len are used."),
  f("maxPerfFeeBps", u16),
  f("minLeaderShareBps", u16),
  f("iocBandMinBps", u16),
  f("iocBandMaxBps", u16),
  f("forceBandStartBps", u16),
  f("forceBandSlopeBpsPerHour", u16),
  f("forceBandCapBps", u16),
  f("maxTurnoverX", u16),
  f("maxMarkIndexDivergenceBps", u16),
  f("platformFeeBps", u16, "Commission on every filled leader order, in bps of the margin the fill uses (max 100)."),
  f("marketWhitelistLen", u8, "0 = every market Phoenix lists."),
  f("programPaused", flag, "Stops new deposits / risk-increasing orders; never withdrawals."),
  f("bump", u8, "Ignored on input."),
  f("maxPositions", u8, "Most simultaneously open positions per vault (1..=4)."),
  f("padding", pad(4)),
];

const vaultBody = [
  f("leader", pk), f("authority", pk, "PDA [\"authority\", vault]: owner of the buffer and of both Phoenix traders."),
  f("tradingTrader", pk, "Phoenix trader [\"trader\", authority, [0, 0]]."), f("reserveTrader", pk, "Phoenix trader [\"trader\", authority, [0, 1]]."),
  f("buffer", pk, "Associated token account of `authority` for the canonical mint."), f("canonicalMint", pk), f("leaderDepositor", pk),
  f("vaultId", u64), f("bufferFree", u64), f("bufferReserved", u64), f("reserveExpectedCollateral", u64), f("leaderFeeUnrequested", u64),
  f("leaderPrincipal", u64), f("depositCap", u64), f("maxOrderNotional", u64),
  f("platformFeeAccrued", u64, "Commission earned but not yet moved out (a liability subtracted from NAV)."),
  f("platformFeePayable", u64, "Commission waiting for claim_platform_fee."),
  f("minDeposit", u64), f("minNavForDeposit", u64), f("turnoverNotional", u64), f("finalNav", u64), f("totalFeesEarned", u64),
  f("totalDeposits", u64), f("totalWithdrawals", u64), f("pendingValue", u64, "Value of the timelocked parameter change."),
  f("lastSweepTs", i64), f("lockupSecs", i64), f("leaderLockupSecs", i64), f("leaderUnwindWindowSecs", i64), f("timelockSecs", i64),
  f("inactivityCloseSecs", i64), f("lastLeaderActionTs", i64), f("closingStartedTs", i64), f("turnoverWindowStart", i64), f("createdTs", i64),
  f("pendingEta", i64),
  f("totalShares", u128), f("cumLiabilities", u128), f("cumFunded", u128), f("sharePriceHwm", u128), f("finalPriceNum", u128),
  f("finalPriceDen", u128), f("depositorClosedLiabilities", u128), f("cumCloseStart", u128), f("platformFeeCumEnd", u128),
  f("maxLeverageBps", u32), f("maxDepositors", u32), f("depositorCount", u32), f("openRequests", u32),
  f("perfFeeBps", u16), f("maxTvlMultiple", u16), f("maxDrawdownCloseBps", u16), f("iocBandBps", u16), f("turnoverCapX", u16),
  f("minLeaderShareBps", u16), f("forceBandStartBps", u16), f("forceBandSlopeBpsPerHour", u16), f("forceBandCapBps", u16),
  f("vaultBump", u8), f("authorityBump", u8), f("status", link("vaultStatus")), f("closeReason", link("closeReason")),
  f("depositsPaused", flag), f("pendingKind", link("paramKind")),
];

const depositorBody = [
  f("vault", pk), f("owner", pk), f("costBasis", u64), f("nextRequestNonce", u64), f("totalDeposited", u64), f("totalWithdrawn", u64),
  f("feesPaid", u64), f("lastDepositTs", i64), f("realizedPnl", i64), f("shares", u128), f("lockedShares", u128),
  f("closedClaimed", flag), f("bump", u8), f("padding", pad(6)),
];

const withdrawRequestBody = [
  f("vault", pk), f("owner", pk), f("nonce", u64), f("requestedTs", i64), f("payoutTotal", u64), f("payoutClaimed", u64), f("feeTotal", u64),
  f("sharesRequested", u128), f("sharesRemaining", u128), f("cumEnd", u128, "FIFO position: claimable once vault.cum_funded reaches it."),
  f("kind", link("requestKind")), f("state", link("requestState")), f("bump", u8), f("padding", pad(5)),
];

// byte size of a field list (only the types used above)
const sizeOf = (fields) => fields.reduce((s, x) => {
  const t = x.type;
  if (t.kind === "numberTypeNode") return s + SIZE[t.format];
  if (t.kind === "publicKeyTypeNode") return s + 32;
  if (t.kind === "booleanTypeNode" || t.kind === "definedTypeLinkNode") return s + 1;
  if (t.kind === "fixedSizeTypeNode") return s + t.size;
  if (t.kind === "arrayTypeNode") return s + SIZE[t.item.format] * t.count.value;
  throw new Error(`no size for ${x.name}`);
}, 0);

// sizes from programs/vault (std::mem::size_of + 8-byte header), see clients/ts/src/layout.json
const EXPECTED = { platformConfig: 256, vault: 648, depositor: 168, withdrawRequest: 168 };
const acct = (name, kind, body, docs, pda) => {
  const size = 8 + sizeOf(body);
  if (size !== EXPECTED[name]) throw new Error(`${name}: ${size} bytes, program says ${EXPECTED[name]}`);
  return accountNode({
    name, docs, size, pda: pda && pdaLinkNode(pda),
    data: structTypeNode([...header(kind), ...body]),
    discriminators: [fieldDiscriminatorNode("kind", 0), fieldDiscriminatorNode("version", 1)],
  });
};

const accounts = [
  acct("platformConfig", 1, platformBody, ["Singleton platform configuration: bounds every vault is created within, plus admin/guardian/fee recipient."], "platform"),
  acct("vault", 2, vaultBody, ["One copy-trading vault."], "vault"),
  acct("depositor", 3, depositorBody, ["A holder's position in a vault (the leader's stake lives here too)."], "depositor"),
  acct("withdrawRequest", 4, withdrawRequestBody, ["A withdrawal (or leader fee) request, paid in FIFO order of valuation."], "withdrawRequest"),
];

// ---------------------------------------------------------------- PDAs
const pdas = [
  pdaNode({ name: "platform", seeds: [constantPdaSeedNodeFromString("utf8", "platform")] }),
  pdaNode({ name: "vault", seeds: [constantPdaSeedNodeFromString("utf8", "vault"), variablePdaSeedNode("leader", pk), variablePdaSeedNode("vaultId", u64)] }),
  pdaNode({ name: "vaultAuthority", seeds: [constantPdaSeedNodeFromString("utf8", "authority"), variablePdaSeedNode("vault", pk)] }),
  pdaNode({ name: "depositor", seeds: [constantPdaSeedNodeFromString("utf8", "depositor"), variablePdaSeedNode("vault", pk), variablePdaSeedNode("owner", pk)] }),
  pdaNode({ name: "withdrawRequest", seeds: [constantPdaSeedNodeFromString("utf8", "wreq"), variablePdaSeedNode("vault", pk), variablePdaSeedNode("owner", pk), variablePdaSeedNode("nonce", u64)] }),
  pdaNode({ name: "tradingTrader", programId: PHOENIX, docs: ["Phoenix trader account of the vault (trades)."],
    seeds: [constantPdaSeedNodeFromString("utf8", "trader"), variablePdaSeedNode("authority", pk), constantPdaSeedNode(bytesTypeNode(), bytesValueNode("base16", "0000"))] }),
  pdaNode({ name: "reserveTrader", programId: PHOENIX, docs: ["Phoenix subaccount of the vault used to move collateral out to the buffer."],
    seeds: [constantPdaSeedNodeFromString("utf8", "trader"), variablePdaSeedNode("authority", pk), constantPdaSeedNode(bytesTypeNode(), bytesValueNode("base16", "0001"))] }),
];

// ---------------------------------------------------------------- instructions
// account spec: [name, "w" | "s" | "ws" | "", docs?, defaultAddress?]
const A = (name, flags = "", docs, def) => instructionAccountNode({
  name, isWritable: flags.includes("w"), isSigner: flags.includes("s"), isOptional: false, docs: docs ? [docs] : [],
  defaultValue: def ? publicKeyValueNode(def) : undefined,
});
const system = () => A("systemProgram", "", undefined, SYSTEM_PROGRAM);
const token = () => A("tokenProgram", "", undefined, ADDR.tokenProgram);

/** The Phoenix block (with one GTI and one ATB arena account, i.e. g = a = 1), as the program expects it after the named accounts. */
const phoenixBlock = () => [
  A("phoenixProgram", "", "Phoenix Eternal program.", ADDR.phoenixProgram),
  A("phoenixLogAuthority", "", undefined, ADDR.phoenixLogAuthority),
  A("phoenixGlobalConfig", "w", undefined, ADDR.phoenixGlobalConfig),
  A("phoenixPerpAssetMap", "w", undefined, ADDR.phoenixPerpAssetMap),
  A("phoenixGlobalVault", "w", undefined, ADDR.phoenixGlobalVault),
  A("phoenixWithdrawQueue", "w", undefined, ADDR.phoenixWithdrawQueue),
  A("hawkeyeProgram", "", "Hawkeye (Phoenix risk view program).", ADDR.hawkeyeProgram),
  A("phoenixTokenProgram", "", undefined, ADDR.tokenProgram),
  A("canonicalMint", "", "Phoenix collateral mint (pUSD).", ADDR.canonicalMint),
  A("phoenixGti", "w", "Global trader index arena (header).", ADDR.phoenixGti),
  A("phoenixAtb", "w", "Active trader buffer arena (header).", ADDR.phoenixAtb),
];
const gaArgs = () => [
  instructionArgumentNode({ name: "gtiCount", type: u8, defaultValue: numberValueNode(1), defaultValueStrategy: "omitted", docs: ["Number of GTI arena accounts in the Phoenix block (1)."] }),
  instructionArgumentNode({ name: "atbCount", type: u8, defaultValue: numberValueNode(1), defaultValueStrategy: "omitted", docs: ["Number of ATB arena accounts in the Phoenix block (1)."] }),
];
const assetsArg = (docs) => instructionArgumentNode({ name: "assetIds", type: arrayTypeNode(u32, prefixedCountNode(u8)), docs: [docs] });
const HELD = "Every market (asset id) the vault holds a position in, at most 8, unique. Proven complete against Phoenix's position count.";
const marketPairs = (docs) => [instructionRemainingAccountsNode(argumentValueNode("marketAccounts"), { isWritable: true, isOptional: true,
  docs: [docs ?? "(orderbook, spline) account pairs of the markets to act on, in that order per market."] })];

const ix = (name, tag, docs, accounts, args = [], remainingAccounts) => instructionNode({
  name, docs: [].concat(docs), accounts, remainingAccounts,
  arguments: [instructionArgumentNode({ name: "discriminator", type: u8, defaultValue: numberValueNode(tag), defaultValueStrategy: "omitted" }), ...args],
  discriminators: [fieldDiscriminatorNode("discriminator")],
});
const argN = (name, type, docs) => instructionArgumentNode({ name, type, docs: docs ? [docs] : [] });

// vault-side account bundle used by the close instructions (14, 15, 19, 20, 21)
const closeAccounts = (callerDocs) => [
  A("caller", "s", callerDocs), A("platform"), A("vault", "w"), A("leaderDepositor"), A("vaultAuthority"), A("buffer", "w"),
  A("tradingTrader", "w"), A("reserveTrader", "w"), ...phoenixBlock(),
];

const instructions = [
  ix("initializePlatform", 0, "Creates the platform singleton. Release builds only accept the compiled-in init authority.",
    [A("admin", "ws"), A("platform", "w"), system()], [argN("config", link("platformConfigData"), "Full PlatformConfig body; must be within the program's hard limits.")]),
  ix("updatePlatformConfig", 1, "Replaces the platform config (admin and bump are kept), only within the compiled-in hard limits.",
    [A("admin", "s"), A("platform", "w")], [argN("config", link("platformConfigData"))]),
  ix("createVault", 2, ["Creates a vault, the leader's depositor account, the buffer and both Phoenix traders, and takes the leader's initial deposit.",
    "Every parameter must sit within the platform bounds."],
    [A("leader", "ws"), A("platform"), A("vault", "w"), A("vaultAuthority"), A("leaderDepositor", "w"), A("leaderToken", "w"),
      A("buffer", "w"), A("tradingTrader", "w"), A("reserveTrader", "w"), system(), token(), A("associatedTokenProgram", "", undefined, ATA_PROGRAM), ...phoenixBlock()],
    [argN("vaultId", u64), argN("perfFeeBps", u16), argN("lockupSecs", i64), argN("maxTvlMultiple", u16, "0 = off; 1 is rejected."),
      argN("inactivityCloseSecs", i64, "0 = off, otherwise at least 1 day."), argN("maxDrawdownCloseBps", u16, "0 = off, < 10000."),
      argN("depositCap", u64), argN("maxDepositors", u32), argN("maxLeverageBps", u32), argN("maxOrderNotional", u64), argN("iocBandBps", u16),
      argN("turnoverCapX", u16), argN("minDeposit", u64), argN("minNavForDeposit", u64), argN("leaderLockupSecs", i64), argN("leaderUnwindWindowSecs", i64),
      argN("timelockSecs", i64), argN("minLeaderShareBps", u16), argN("forceBandStartBps", u16), argN("forceBandSlopeBpsPerHour", u16),
      argN("forceBandCapBps", u16), argN("initialDeposit", u64), ...gaArgs()]),
  ix("deposit", 3, "Deposits canonical-mint tokens and mints shares at the current NAV (creates the depositor account on first deposit).",
    [A("user", "ws"), A("platform"), A("vault", "w"), A("depositor", "w"), A("userToken", "w"), A("buffer", "w"), A("vaultAuthority"),
      A("tradingTrader"), A("reserveTrader"), A("leaderDepositor"), system(), ...phoenixBlock()],
    [argN("amount", u64), ...gaArgs(), assetsArg(HELD)]),
  ix("sweepBufferToPhoenix", 4, "Permissionless crank: moves idle deposits from the buffer into the Phoenix trading account (only while no request waits).",
    [A("caller", "s"), A("platform"), A("vault", "w"), A("vaultAuthority"), A("buffer", "w"), A("tradingTrader", "w"), ...phoenixBlock()], gaArgs()),
  ix("leaderPlaceIoc", 5, ["Leader places an IOC order; the program builds the order and enforces price band, notional, position limit, leverage and turnover."],
    [A("leader", "s"), A("platform"), A("vault", "w"), A("vaultAuthority"), A("tradingTrader", "w"), A("orderbook", "w"), A("spline", "w"), ...phoenixBlock()],
    [argN("side", link("side")), argN("numBaseLots", u64), argN("priceInTicks", u64), argN("reduceOnly", flag), ...gaArgs(),
      assetsArg("Every OTHER market the vault holds a position in (the traded one is added automatically).")]),
  ix("leaderCancelAll", 6, "Leader cancels all resting orders of the vault in one market.",
    [A("leader", "s"), A("vault", "w"), A("vaultAuthority"), A("tradingTrader", "w"), A("orderbook", "w"), A("spline", "w"), ...phoenixBlock()], gaArgs()),
  ix("leaderPing", 7, "Proves leader liveness for the optional inactivity close.", [A("leader", "s"), A("vault", "w")]),
  ix("requestWithdraw", 8, "Locks shares into a new WithdrawRequest (nonce = depositor.next_request_nonce). The price is fixed later, when processed.",
    [A("owner", "ws"), A("platform"), A("vault", "w"), A("depositor", "w"), A("withdrawRequest", "w"), system()], [argN("shares", u128)]),
  ix("processWithdraw", 9, ["Permissionless: values a request. Path A pays from buffer / free collateral without touching positions;",
    "Path B reduces every position pro-rata (leader-only during the unwind window, then anyone)."],
    [A("caller", "s"), A("platform"), A("vault", "w"), A("depositor", "w"), A("withdrawRequest", "w"), A("vaultAuthority"), A("buffer", "w"),
      A("tradingTrader", "w"), A("reserveTrader", "w"), ...phoenixBlock()],
    [...gaArgs(), assetsArg(HELD)], marketPairs("(orderbook, spline) pair for every open position, any order. Needed for Path B only.")),
  ix("phoenixWithdrawBatch", 10, "Permissionless, any status: withdraws the reserve trader's entire collateral to the buffer.",
    [A("caller", "s"), A("vault", "w"), A("vaultAuthority"), A("buffer", "w"), A("reserveTrader", "w"), ...phoenixBlock()], gaArgs()),
  ix("syncReserve", 11, "Permissionless: accounts reserve collateral that has reached the buffer.",
    [A("vault", "w"), A("buffer"), A("reserveTrader"), ...phoenixBlock()], gaArgs()),
  ix("claimWithdraw", 12, "Pays a valued request to the owner's token account, in FIFO order of valuation.",
    [A("owner", "ws"), A("vault", "w"), A("depositor", "w", "The owner's depositor (the leader's for fee requests)."), A("withdrawRequest", "w"),
      A("vaultAuthority"), A("buffer", "w"), A("ownerToken", "w"), token()]),
  ix("leaderRequestFee", 13, "Leader queues earned performance fee (<= vault.leader_fee_unrequested) as a WithdrawRequest.",
    [A("leader", "ws"), A("vault", "w"), A("leaderDepositor", "w"), A("withdrawRequest", "w"), system()], [argN("amount", u64)]),
  ix("leaderExit", 14, "Leader closes the vault: flattens positions in this transaction and finalizes if flat. Leader is paid last.",
    closeAccounts("The leader."), gaArgs(), marketPairs("(orderbook, spline) pairs of the markets to flatten.")),
  ix("closeUnwind", 15, "Permissionless: keeps flattening a closing vault with a band that widens by the hour.",
    closeAccounts(), gaArgs(), marketPairs("(orderbook, spline) pairs of the markets to flatten.")),
  ix("finalizeClose", 16, "Permissionless: freezes the final share price once the trading account is flat.",
    [A("caller", "s"), A("vault", "w"), A("leaderDepositor"), A("vaultAuthority"), A("buffer", "w"), A("tradingTrader", "w"), A("reserveTrader", "w"), ...phoenixBlock()], gaArgs()),
  ix("claimClosed", 17, "Pays shares x final price (minus own performance fee) from a closed vault. The leader can claim only after everyone else is funded.",
    [A("owner", "ws"), A("vault", "w"), A("depositor", "w"), A("vaultAuthority"), A("buffer", "w"), A("ownerToken", "w"), token()]),
  ix("closeInactive", 19, "Permissionless: closes a vault whose leader has been inactive longer than inactivity_close_secs.",
    closeAccounts(), gaArgs(), marketPairs("(orderbook, spline) pairs of the markets to flatten.")),
  ix("closeDrawdown", 20, "Permissionless: closes a vault whose share price fell max_drawdown_close_bps below its high-water mark.",
    closeAccounts(), [...gaArgs(), assetsArg(HELD)], marketPairs("(orderbook, spline) pairs of the markets to flatten.")),
  ix("closeMarketClosed", 21, "Permissionless: closes a vault holding a position in a market Phoenix has closed.",
    closeAccounts(), gaArgs(), marketPairs("(orderbook, spline) pairs; the FIRST pair is the closed market the vault holds a position in.")),
  ix("proposeParams", 22, ["Leader changes a vault parameter. Safer-for-depositors changes apply at once; riskier ones wait vault.timelock_secs.",
    "The performance fee can only go down. kind = none cancels a pending change."],
    [A("leader", "s"), A("platform"), A("vault", "w")], [argN("kind", link("paramKind")), argN("value", u64)]),
  ix("applyParams", 23, "Leader applies the pending parameter change after its timelock.", [A("leader", "s"), A("platform"), A("vault", "w")]),
  ix("pauseDeposits", 24, "Platform guardian or vault leader pauses new deposits (never withdrawals).", [A("signer", "s"), A("platform"), A("vault", "w")]),
  ix("unpauseDeposits", 25, "Platform guardian or vault leader resumes deposits.", [A("signer", "s"), A("platform"), A("vault", "w")]),
  ix("closeRequest", 26, "Returns the rent of a request that can no longer be used (claimed, or dropped by a vault close).",
    [A("owner", "ws"), A("vault"), A("withdrawRequest", "w")]),
  ix("collectPlatformFee", 27, "Permissionless crank: moves accrued platform commission into the reserved pot (NAV unchanged).",
    [A("caller", "s"), A("platform"), A("vault", "w"), A("vaultAuthority"), A("buffer", "w"), A("tradingTrader", "w"), A("reserveTrader", "w"), ...phoenixBlock()],
    [...gaArgs(), assetsArg(HELD)]),
  ix("claimPlatformFee", 28, "Permissionless: pays collected commission to the platform fee recipient's token account (FIFO with depositor payouts).",
    [A("caller", "s"), A("platform"), A("vault", "w"), A("vaultAuthority"), A("buffer", "w"), A("recipientToken", "w"), token()]),
  ix("updateHighWaterMark", 29, "Permissionless crank: raises the share price high-water mark from min(mark, index) NAV. Only ever goes up.",
    [A("caller", "s"), A("platform"), A("vault", "w"), A("vaultAuthority"), A("buffer", "w"), A("tradingTrader"), A("reserveTrader", "w"), ...phoenixBlock()],
    [...gaArgs(), assetsArg(HELD)]),
  ix("repairReserve", 30, "Permissionless, any status: restores reserve collateral that was swept back to the trading account and pays it to the buffer.",
    [A("caller", "s"), A("vault", "w"), A("vaultAuthority"), A("buffer", "w"), A("tradingTrader", "w"), A("reserveTrader", "w"), ...phoenixBlock()], gaArgs()),
];

// ---------------------------------------------------------------- errors (programs/vault/src/error.rs, codes from 6000)
const ERRORS = [
  ["invalidAccount", "Invalid account"], ["invalidOwner", "Account not owned by the vault program"], ["invalidPda", "Account address does not match the expected PDA"],
  ["invalidDiscriminator", "Wrong account kind, version or size"], ["missingSigner", "Missing or wrong signer"], ["notWritable", "Account must be writable"],
  ["invalidPhoenixAccount", "Invalid Phoenix account"], ["invalidHawkeyeReturn", "Invalid Hawkeye return data"],
  ["positionAuthorityMismatch", "Phoenix trader authority / position authority is not the vault authority"], ["traderNotReady", "Phoenix trader is not activated"],
  ["exchangeInactive", "Phoenix exchange is not active"], ["marketNotWhitelisted", "Market not allowed"], ["marketNotActive", "Market not active"],
  ["vaultNotActive", "Vault is not active"], ["vaultNotClosing", "Vault is not closing"], ["vaultNotClosed", "Vault is not closed"],
  ["depositsPaused", "Deposits are paused"], ["programPaused", "Program is paused"], ["depositTooSmall", "Deposit below minimum"],
  ["depositCapExceeded", "Deposit cap exceeded"], ["tvlMultipleExceeded", "TVL multiple of the leader stake exceeded"],
  ["maxDepositorsReached", "Maximum number of depositors reached"], ["navTooLow", "NAV too low"], ["vaultInsolvent", "Vault is insolvent"],
  ["vaultLiquidatable", "Vault is liquidatable"], ["staleMark", "Mark price is stale"], ["markIndexDivergence", "Mark and index prices diverge too much"],
  ["zeroShares", "Operation would mint or burn zero shares"], ["priceOutsideBand", "Limit price outside the allowed band"],
  ["orderNotionalTooLarge", "Order notional too large"], ["leverageExceeded", "Leverage limit exceeded"], ["turnoverExceeded", "Daily turnover limit exceeded"],
  ["lockupActive", "Lockup period still active"], ["insufficientShares", "Insufficient free shares"],
  ["leaderWithdrawNotAllowed", "Leader withdrawal not allowed"],
  ["unwindWindowActive", "Only the leader may reduce positions during the unwind window"], ["insufficientWithdrawable", "Insufficient withdrawable collateral"],
  ["requestNotProcessable", "Request cannot be processed"], ["notClaimable", "Not claimable yet"], ["alreadyClaimed", "Already claimed"],
  ["leaderClaimLocked", "Leader is paid last: other holders are not fully funded yet"], ["feeIncreaseNotAllowed", "Performance fee can only decrease"],
  ["paramOutOfBounds", "Parameter out of bounds"], ["timelockActive", "Timelock still active"], ["positionsRemaining", "Positions remain open"],
  ["closeConditionNotMet", "Close condition not met"], ["mathOverflow", "Math overflow"], ["divisionByZero", "Division by zero"],
  ["invalidInstruction", "Invalid instruction data"], ["alreadyInitialized", "Account already initialized"], ["openRequestsExist", "Open withdrawal requests exist"],
  ["platformFeeNothingDue", "No platform fee due"], ["positionSetIncomplete", "The asset list does not cover every open position"],
  ["positionLimitExceeded", "Position limit exceeded"], ["collateralNotWithdrawable", "Collateral cannot leave Phoenix yet (withdraw throttle); retry later"],
];
const errors = ERRORS.map(([name, message], i) => errorNode({ name, code: 6000 + i, message }));

// ---------------------------------------------------------------- assemble
definedTypes.push(definedTypeNode({ name: "platformConfigData", docs: ["PlatformConfig account body (without the 8-byte header)."], type: structTypeNode(platformBody) }));

const root = rootNode(programNode({
  name: "phoenixVault", publicKey: PROGRAM_ID, version: VERSION, origin: undefined,
  docs: ["Copy-trading vaults on Phoenix Eternal (Solana perps). Instruction data = 1-byte tag + little-endian fields."],
  accounts, instructions, definedTypes, pdas, errors,
}));

const out = new URL("../idl/phoenix_vault.json", import.meta.url);
writeFileSync(out, JSON.stringify(root, null, 2) + "\n");
console.log(`wrote ${out.pathname}: ${accounts.length} accounts, ${instructions.length} instructions, ${errors.length} errors, ${pdas.length} pdas`);
