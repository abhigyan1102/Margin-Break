import { isSolanaAddress, PhoenixReadError, Wire } from "./wire.js";

const triggerFields = [
  "takeProfitTriggers",
  "stopLossTriggers",
  "conditionalTakeProfitTriggers",
  "conditionalStopLossTriggers",
] as const;

const accountAmounts = [
  "effectiveCollateral",
  "effectiveCollateralForWithdrawals",
  "withdrawableQuoteCollateral",
  "lockedDepositRemaining",
  "unrealizedPnl",
  "discountedUnrealizedPnl",
  "unsettledFundingOwed",
  "accumulatedFunding",
  "portfolioValue",
  "maintenanceMargin",
  "cancelMargin",
  "initialMargin",
  "initialMarginForWithdrawals",
] as const;

const positionAmounts = [
  "positionValue",
  "positionInitialMargin",
  "initialMargin",
  "maintenanceMargin",
  "backstopMargin",
  "limitOrderMargin",
  "liquidationPrice",
] as const;

function unsupported(wire: Wire, detail: string): never {
  throw new PhoenixReadError("unsupported-account", wire.source, detail);
}

export function validateIdentity(
  wire: Wire,
  row: Record<string, unknown>,
  authority: string,
) {
  if (
    row.authority !== authority ||
    wire.small(row.traderPdaIndex, "traderPdaIndex", 255) !== 0
  ) {
    wire.invalid("authority or traderPdaIndex");
  }
}

// Rise v1 snapshots omit empty collections and default them to [].
function optionalRows(wire: Wire, value: unknown, field: string) {
  return value === undefined ? [] : wire.rows(value, field);
}

function assertNoOrders(wire: Wire, row: Record<string, unknown>) {
  const positions = optionalRows(wire, row.positions, "positions");
  const orders = optionalRows(wire, row.orders, "orders");
  const triggers = optionalRows(wire, row.triggers, "triggers");
  const splines = optionalRows(wire, row.splines, "splines");
  const hasPositionTriggers = positions.some((position) =>
    triggerFields.some((field) => wire.rows(position[field], field).length > 0),
  );
  // An unfamiliar nonempty group cannot establish that this account is order-free.
  if (
    orders.length > 0 ||
    splines.length > 0 ||
    hasPositionTriggers ||
    triggers.length > 0
  ) {
    unsupported(wire, "open orders, splines or triggers");
  }
}

export function traderState(value: unknown, authority: string, source: string) {
  const wire: Wire = new Wire(source);
  const data = wire.object(value, "trader response");
  validateIdentity(wire, data, authority);
  const snapshot = wire.object(data.snapshot, "snapshot");
  if (wire.small(snapshot.version, "snapshot.version", 255) !== 1)
    wire.invalid("snapshot version");

  const accounts = new Map<
    number,
    { account: Record<string, unknown>; positions: Record<string, unknown>[] }
  >();
  for (const account of wire.rows(
    snapshot.subaccounts,
    "snapshot.subaccounts",
  )) {
    const index = wire.small(account.subaccountIndex, "subaccountIndex", 255);
    if (accounts.has(index)) wire.invalid("unique subaccount indices");
    const positions = optionalRows(wire, account.positions, "positions").filter(
      (position) =>
        wire.integer(position.basePositionLots, "basePositionLots") !== 0n,
    );
    accounts.set(index, { account, positions });
  }
  if (
    [...accounts].some(
      ([index, entry]) => index !== 0 && entry.positions.length > 0,
    )
  ) {
    unsupported(wire, "isolated position present");
  }

  const cross = accounts.get(0);
  if (!cross)
    throw new PhoenixReadError(
      "trader-absent",
      source,
      "cross subaccount absent",
    );
  for (const { account } of accounts.values()) assertNoOrders(wire, account);
  const [position] = cross.positions;
  if (!position)
    throw new PhoenixReadError(
      "empty-position",
      source,
      "no open cross-margin position",
    );
  if (cross.positions.length !== 1 || position.symbol !== "BTC") {
    unsupported(wire, "requires a single open BTC cross-margin position");
  }
  const account = cross.account;
  const spots = new Set<number>();
  let sol:
    | {
        assetIndex: number;
        balance: bigint;
        decimals: number;
        maxBalance: bigint;
      }
    | undefined;
  for (const spot of wire.rows(account.spotCollaterals, "spotCollaterals")) {
    const assetIndex = wire.small(spot.assetIndex, "assetIndex", 0xffffffff);
    if (spots.has(assetIndex)) wire.invalid("unique spot asset indices");
    spots.add(assetIndex);
    const balance = wire.unsigned(spot.balance, "spot balance");
    if (spot.symbol !== "SOL") {
      if (balance !== 0n) unsupported(wire, "nonzero spot balance outside SOL");
      continue;
    }
    if (sol) wire.invalid("unique SOL balance");
    const decimals = wire.small(spot.decimals, "spot decimals", 30);
    const maxBalance = wire.unsigned(spot.maxBalance, "SOL maxBalance");
    if (maxBalance === 0n || balance > maxBalance)
      wire.invalid("SOL accounted balance cap");
    sol = { assetIndex, balance, decimals, maxBalance };
  }
  if (!sol) wire.invalid("explicit SOL balance");

  if (account.marginError !== undefined) {
    throw new PhoenixReadError(
      "unavailable",
      source,
      "Phoenix margin enrichment unavailable",
    );
  }
  const margin = wire.object(account.margin, "margin enrichment");
  const btcMargin = wire.object(
    wire.object(margin.positions, "margin.positions").BTC,
    "margin.positions.BTC",
  );
  if (
    typeof margin.riskState !== "string" ||
    typeof margin.riskTier !== "string"
  )
    wire.invalid("margin risk labels");

  const locked =
    account.lockedDeposit == null
      ? undefined
      : wire.object(account.lockedDeposit, "lockedDeposit");
  const escrowRequests = optionalRows(
    wire,
    account.escrowRequests,
    "escrowRequests",
  );
  return {
    slot: wire.slot(data.slot),
    slotIndex: wire.small(data.slotIndex, "slotIndex", 0xffffffff),
    sequence: wire.unsigned(account.sequence, "sequence"),
    usdcQuoteLots: wire.integer(account.collateral, "collateral"),
    sol,
    lockedDeposit:
      locked === undefined
        ? null
        : {
            lockedQuoteLots: wire.unsigned(
              locked.lockedQuoteLots,
              "lockedQuoteLots",
            ),
            consumedQuoteLots: wire.unsigned(
              locked.consumedQuoteLots,
              "consumedQuoteLots",
            ),
          },
    pendingEscrowRequests: escrowRequests.length,
    position: {
      symbol: "BTC" as const,
      sequence: wire.unsigned(
        position.positionSequenceNumber,
        "positionSequenceNumber",
      ),
      baseLots: wire.integer(position.basePositionLots, "basePositionLots"),
      entryPriceTicks: wire.unsigned(
        position.entryPriceTicks,
        "entryPriceTicks",
      ),
      virtualQuoteLots: wire.integer(
        position.virtualQuotePositionLots,
        "virtualQuotePositionLots",
      ),
      unsettledFundingQuoteLots: wire.integer(
        position.unsettledFundingQuoteLots,
        "unsettledFundingQuoteLots",
      ),
      accumulatedFundingQuoteLots: wire.integer(
        position.accumulatedFundingQuoteLots,
        "accumulatedFundingQuoteLots",
      ),
    },
    phoenixMargin: {
      ...wire.tokens(margin, accountAmounts),
      riskState: margin.riskState,
      riskTier: margin.riskTier,
      btc: wire.tokens(btcMargin, positionAmounts),
    },
  };
}

export function twapSlot(value: unknown, authority: string, source: string) {
  const wire: Wire = new Wire(source);
  const data = wire.object(value, "TWAP response");
  validateIdentity(wire, data, authority);
  for (const row of wire.rows(data.accounts, "TWAP accounts")) {
    if (row.order !== undefined) unsupported(wire, "TWAP order present");
    if (!isSolanaAddress(row.twapAccount) || Object.keys(row).length !== 4)
      wire.invalid("known empty TWAP account shape");
    wire.small(row.traderSubaccountIndex, "TWAP traderSubaccountIndex", 255);
    wire.small(row.assetId, "TWAP assetId", 0xffffffff);
    wire.unsigned(row.sequenceNumber, "TWAP sequenceNumber");
  }
  return wire.slot(data.slot);
}
