import { isSolanaAddress, PhoenixReadError, Wire } from "./wire.js";

export function btcMarket(value: unknown, source: string) {
  const wire: Wire = new Wire(source);
  const market = wire.object(value, "market");
  if (market.symbol !== "BTC" || !isSolanaAddress(market.marketPubkey))
    wire.invalid("BTC market identity");
  if (market.marketStatus !== "active" || market.isolatedOnly !== false) {
    throw new PhoenixReadError(
      "unavailable",
      source,
      "active BTC cross-margin market unavailable",
    );
  }

  const bps = (value: unknown, field: string) =>
    wire.small(value, field, 10_000);
  const stats = wire.object(market.statsSnapshot, "statsSnapshot");
  const risk = wire.object(market.riskFactors, "riskFactors");
  const leverageTiers = wire
    .rows(market.leverageTiers, "leverageTiers")
    .map((tier) => ({
      maxLeverage: wire.positiveDecimal(tier.maxLeverage, "maxLeverage"),
      maxSizeBaseLots: wire.unsigned(tier.maxSizeBaseLots, "maxSizeBaseLots"),
      limitOrderRiskFactorBps: bps(
        tier.limitOrderRiskFactorBps,
        "limitOrderRiskFactorBps",
      ),
    }));
  const tickSize = wire.unsigned(market.tickSize, "tickSize");
  if (leverageTiers.length === 0 || tickSize === 0n)
    wire.invalid("BTC sizing or leverage tiers");

  return {
    symbol: "BTC" as const,
    marketPubkey: market.marketPubkey,
    assetId: wire.small(market.assetId, "assetId", 0xffffffff),
    tickSize,
    baseLotsDecimals: wire.small(
      market.baseLotsDecimals,
      "baseLotsDecimals",
      30,
    ),
    takerFee: wire.decimal(market.takerFee, "takerFee"),
    makerFee: wire.decimal(market.makerFee, "makerFee"),
    leverageTiers,
    riskFactorsBps: {
      maintenance: bps(risk.maintenanceBps, "maintenanceBps"),
      backstop: bps(risk.backstopBps, "backstopBps"),
      highRisk: bps(risk.highRiskBps, "highRiskBps"),
      upnl: bps(risk.upnlBps, "upnlBps"),
      upnlForWithdrawals: bps(
        risk.upnlForWithdrawalsBps,
        "upnlForWithdrawalsBps",
      ),
      cancelOrder: bps(risk.cancelOrderBps, "cancelOrderBps"),
    },
    openInterestCapBaseLots: wire.unsigned(
      market.openInterestCapBaseLots,
      "openInterestCapBaseLots",
    ),
    maxLiquidationSizeBaseLots: wire.unsigned(
      market.maxLiquidationSizeBaseLots,
      "maxLiquidationSizeBaseLots",
    ),
    fundingIntervalSeconds: wire.unsigned(
      market.fundingIntervalSeconds,
      "fundingIntervalSeconds",
    ),
    fundingPeriodSeconds: wire.unsigned(
      market.fundingPeriodSeconds,
      "fundingPeriodSeconds",
    ),
    maxFundingRatePerInterval: wire.unsigned(
      market.maxFundingRatePerInterval,
      "maxFundingRatePerInterval",
    ),
    stats: {
      slot: wire.slot(stats.slot, "statsSnapshot.slot"),
      slotIndex: wire.small(
        stats.slotIndex,
        "statsSnapshot.slotIndex",
        0xffffffff,
      ),
      fundingStartIntervalTimestampSeconds: wire.unsigned(
        stats.fundingStartIntervalTimestamp,
        "fundingStartIntervalTimestamp",
      ),
      cumulativeFundingRate: wire.integer(
        stats.cumulativeFundingRate,
        "cumulativeFundingRate",
      ),
      openInterestBaseLots: wire.unsigned(
        stats.openInterestBaseLots,
        "openInterestBaseLots",
      ),
    },
  };
}

function slottedPrice(
  wire: Wire,
  field: string,
  value: unknown,
  responseSlot: bigint,
) {
  const price = wire.object(value, field);
  const slot = wire.slot(price.slot, `${field}.slot`);
  if (slot > responseSlot) wire.invalid(`${field}.slot against response slot`);
  return { usd: wire.positiveDecimal(price.price, `${field}.price`), slot };
}

export function btcMark(value: unknown, source: string) {
  const wire: Wire = new Wire(source);
  const data = wire.object(value, "BTC mark");
  if (data.symbol !== "BTC") wire.invalid("BTC mark symbol");
  const responseSlot = wire.slot(data.slot);
  return {
    ...slottedPrice(wire, "markPrice", data.markPrice, responseSlot),
    responseSlot,
    responseSlotIndex: wire.small(data.slotIndex, "slotIndex", 0xffffffff),
  };
}

export function solCollateralIndex(value: unknown, source: string) {
  const wire: Wire = new Wire(source);
  const data = wire.object(value, "SOL market view");
  const market = wire.object(data.market, "market");
  if (market.symbol !== "SOL") wire.invalid("SOL market symbol");
  if (market.marketStatus !== "active") {
    throw new PhoenixReadError(
      "unavailable",
      source,
      "active SOL pricing market unavailable",
    );
  }
  const responseSlot = wire.slot(data.slot);
  return {
    kind: "phoenix-spot-index" as const,
    ...slottedPrice(wire, "spotPrice", market.spotPrice, responseSlot),
    responseSlot,
    perpAssetIndex: wire.small(market.assetId, "market.assetId", 0xffffffff),
  };
}

export function collateralRegistry(value: unknown, source: string) {
  const wire: Wire = new Wire(source);
  const data = wire.object(value, "registry");
  const seenIndices = new Set<number>();
  const bySymbol = new Map<
    string,
    { assetIndex: number; decimals: number; spot: unknown }
  >();
  for (const asset of wire.rows(data.assets, "assets")) {
    const assetIndex = wire.small(asset.assetIndex, "assetIndex", 0xffffffff);
    if (
      typeof asset.symbol !== "string" ||
      seenIndices.has(assetIndex) ||
      bySymbol.has(asset.symbol)
    ) {
      wire.invalid("unique registry symbols and indices");
    }
    seenIndices.add(assetIndex);
    bySymbol.set(asset.symbol, {
      assetIndex,
      decimals: wire.small(asset.decimals, "asset decimals", 30),
      spot: asset.spot,
    });
  }
  const usdc = bySymbol.get("USDC");
  const sol = bySymbol.get("SOL");
  if (
    !usdc ||
    usdc.decimals !== 6 ||
    usdc.spot != null ||
    !sol ||
    sol.decimals !== 9
  ) {
    wire.invalid("USDC quote and native SOL registry entries");
  }
  const spot = wire.object(sol.spot, "SOL spot config");
  if (
    spot.isActive !== true ||
    spot.perpMarketSymbol !== "SOL" ||
    spot.mint != null ||
    spot.oraclePrice != null
  ) {
    wire.invalid("active native SOL bound to the SOL pricing market");
  }
  const min = wire.small(
    spot.minMarginDiscountBps,
    "minMarginDiscountBps",
    10_000,
  );
  const max = wire.small(
    spot.maxMarginDiscountBps,
    "maxMarginDiscountBps",
    10_000,
  );
  if (min > max) wire.invalid("SOL margin discount bounds");

  return {
    slot: wire.slot(data.slot),
    usdc: { assetIndex: usdc.assetIndex, decimals: usdc.decimals },
    sol: {
      assetIndex: sol.assetIndex,
      decimals: sol.decimals,
      perpAssetIndex: wire.small(
        spot.perpAssetIndex,
        "perpAssetIndex",
        0xffffffff,
      ),
      maxPerTraderBalance: wire.unsigned(
        spot.maxPerTraderBalance,
        "maxPerTraderBalance",
      ),
      maxGlobalBalance: wire.unsigned(
        spot.maxGlobalBalance,
        "maxGlobalBalance",
      ),
      currGlobalBalance: wire.unsigned(
        spot.currGlobalBalance,
        "currGlobalBalance",
      ),
      minMarginDiscountBps: min,
      maxMarginDiscountBps: max,
      maxLiquidationDiscountBps: wire.small(
        spot.maxLiquidationDiscountBps,
        "maxLiquidationDiscountBps",
        10_000,
      ),
      minLiquidationSlippageBps: wire.small(
        spot.minLiquidationSlippageBps,
        "minLiquidationSlippageBps",
        10_000,
      ),
      maxLiquidationSize: wire.unsigned(
        spot.maxLiquidationSize,
        "maxLiquidationSize",
      ),
    },
  };
}
