// Two synthetic 32-byte base58 authorities. The browser routes never leave the test.
export const authority = "1".repeat(31) + "2";
export const otherAuthority = "1".repeat(31) + "3";

function token(value: number) {
  return { value, decimals: 6, ui: (value / 1_000_000).toFixed(6) };
}

export function trader({
  address = authority,
  slot = 1000,
  funded = false,
  mode = "observe",
} = {}) {
  const collateral = address === authority ? 10_000_000 : 11_000_000;
  const zero = token(0);
  const initial = token(125_000);
  const maintenance = token(62_500);
  const position = {
    symbol: mode === "unsupported" ? "ETH" : "BTC",
    positionSequenceNumber: 1,
    basePositionLots: -1,
    entryPriceTicks: 50_000,
    virtualQuotePositionLots: 5_000_000,
    unsettledFundingQuoteLots: 0,
    accumulatedFundingQuoteLots: 0,
    takeProfitTriggers: [],
    stopLossTriggers: [],
    conditionalTakeProfitTriggers: [],
    conditionalStopLossTriggers: [],
  };
  return {
    authority: address,
    traderPdaIndex: 0,
    slot,
    slotIndex: 1,
    snapshot: {
      version: 1,
      subaccounts: [
        {
          subaccountIndex: 0,
          collateral,
          sequence: 1,
          spotCollaterals: [
            {
              assetIndex: 2,
              symbol: "SOL",
              decimals: 9,
              balance: funded ? 100_000_000 : 0,
              maxBalance: 1_000_000_000,
            },
          ],
          orders: [],
          triggers: [],
          splines: [],
          positions: mode === "empty" ? [] : [position],
          margin: {
            effectiveCollateral: token(collateral),
            effectiveCollateralForWithdrawals: token(collateral),
            withdrawableQuoteCollateral: zero,
            lockedDepositRemaining: zero,
            unrealizedPnl: zero,
            discountedUnrealizedPnl: zero,
            unsettledFundingOwed: zero,
            accumulatedFunding: zero,
            portfolioValue: token(collateral),
            maintenanceMargin: maintenance,
            cancelMargin: zero,
            initialMargin: initial,
            initialMarginForWithdrawals: initial,
            riskState: "healthy",
            riskTier: "safe",
            positions: {
              BTC: {
                positionValue: token(-5_000_000),
                positionInitialMargin: initial,
                initialMargin: initial,
                maintenanceMargin: maintenance,
                backstopMargin: zero,
                limitOrderMargin: zero,
                liquidationPrice: zero,
              },
            },
          },
        },
      ],
    },
  };
}

export const marketReads: Record<string, unknown> = {
  "/v1/view/exchange/market/BTC": {
    symbol: "BTC",
    assetId: 3,
    marketPubkey: otherAuthority,
    marketStatus: "active",
    isolatedOnly: false,
    tickSize: 100,
    baseLotsDecimals: 4,
    takerFee: 0,
    makerFee: 0,
    leverageTiers: [
      {
        maxLeverage: 40,
        maxSizeBaseLots: 100,
        limitOrderRiskFactorBps: 10_000,
      },
    ],
    riskFactors: {
      maintenanceBps: 5_000,
      backstopBps: 2_000,
      highRiskBps: 1_000,
      upnlBps: 10_000,
      upnlForWithdrawalsBps: 7_000,
      cancelOrderBps: 7_000,
    },
    fundingIntervalSeconds: 3_600,
    fundingPeriodSeconds: 28_800,
    maxFundingRatePerInterval: 0,
    openInterestCapBaseLots: 200,
    maxLiquidationSizeBaseLots: 100,
    statsSnapshot: {
      slot: 1001,
      slotIndex: 1,
      fundingStartIntervalTimestamp: 1,
      cumulativeFundingRate: 0,
      openInterestBaseLots: 100,
    },
  },
  "/v1/market/BTC/mark-price": {
    slot: 1001,
    slotIndex: 1,
    symbol: "BTC",
    markPrice: { slot: 1001, price: 50_000 },
  },
  "/v1/collateral/assets": {
    slot: 1001,
    assets: [
      { assetIndex: 1, decimals: 6, symbol: "USDC" },
      {
        assetIndex: 2,
        decimals: 9,
        symbol: "SOL",
        spot: {
          isActive: true,
          perpMarketSymbol: "SOL",
          perpAssetIndex: 0,
          maxPerTraderBalance: 1_000_000_000,
          maxGlobalBalance: 2_000_000_000,
          currGlobalBalance: 100_000_000,
          minMarginDiscountBps: 2_000,
          maxMarginDiscountBps: 2_000,
          maxLiquidationDiscountBps: 150,
          minLiquidationSlippageBps: 20,
          maxLiquidationSize: 1_000_000_000,
        },
      },
    ],
  },
  "/v1/view/market/SOL": {
    slot: 1001,
    market: {
      symbol: "SOL",
      marketStatus: "active",
      assetId: 0,
      spotPrice: { slot: 1001, price: 60 },
      markPrice: { slot: 1001, price: 61 },
    },
  },
};
