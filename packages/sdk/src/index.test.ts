import { describe, expect, it, vi } from "vitest";

import {
  PhoenixReadError,
  readPhoenixBtcSnapshot,
  readPhoenixBtcTraderObservation,
  sdkStage,
} from "./index.js";

const authority = "11111111111111111111111111111111";
const paths = {
  trader: `/v1/trader/state/${authority}`,
  twap: `/v1/trader/${authority}/twap`,
  market: "/v1/view/exchange/market/BTC",
  mark: "/v1/market/BTC/mark-price",
  registry: "/v1/collateral/assets",
  sol: "/v1/view/market/SOL",
  rpc: "/",
} as const;

const margin = { value: 1234, decimals: 6, ui: "0.001234" };

function syntheticResponses() {
  const position = {
    symbol: "BTC",
    positionSequenceNumber: "5",
    basePositionLots: "-33",
    entryPriceTicks: "50123",
    virtualQuotePositionLots: "9007199254740993",
    unsettledFundingQuoteLots: "0",
    accumulatedFundingQuoteLots: "-13",
    takeProfitTriggers: [] as object[],
    stopLossTriggers: [] as object[],
    conditionalTakeProfitTriggers: [] as object[],
    conditionalStopLossTriggers: [] as object[],
  };
  const account = {
    subaccountIndex: 0,
    collateral: "9007199254740993",
    sequence: 7,
    spotCollaterals: [
      {
        assetIndex: 100,
        symbol: "SOL",
        balance: "12",
        decimals: 9,
        maxBalance: "1000",
      },
    ],
    positions: [position],
    orders: [] as object[],
    triggers: [] as object[],
    splines: [] as object[],
    margin: {
      effectiveCollateral: margin,
      effectiveCollateralForWithdrawals: margin,
      withdrawableQuoteCollateral: margin,
      lockedDepositRemaining: margin,
      unrealizedPnl: margin,
      discountedUnrealizedPnl: margin,
      unsettledFundingOwed: margin,
      accumulatedFunding: margin,
      portfolioValue: margin,
      maintenanceMargin: margin,
      cancelMargin: margin,
      initialMargin: margin,
      initialMarginForWithdrawals: margin,
      riskState: "healthy",
      riskTier: "safe",
      positions: {
        BTC: {
          positionValue: margin,
          positionInitialMargin: margin,
          initialMargin: margin,
          maintenanceMargin: margin,
          backstopMargin: margin,
          limitOrderMargin: margin,
          liquidationPrice: { value: -1, decimals: 0, ui: "-1" },
        },
      },
    },
  };
  return {
    trader: {
      authority,
      traderPdaIndex: 0,
      slot: 999,
      slotIndex: 3,
      snapshot: { version: 1, subaccounts: [account] },
    },
    twap: { authority, traderPdaIndex: 0, slot: 998, accounts: [] as object[] },
    market: {
      symbol: "BTC",
      assetId: 1,
      marketPubkey: authority,
      marketStatus: "active",
      isolatedOnly: false,
      tickSize: 100,
      baseLotsDecimals: 4,
      takerFee: 0.00035,
      makerFee: 0.00005,
      leverageTiers: [
        {
          maxLeverage: 40,
          maxSizeBaseLots: "123456789",
          limitOrderRiskFactorBps: 10000,
        },
      ],
      riskFactors: {
        maintenanceBps: 5000,
        backstopBps: 2000,
        highRiskBps: 1000,
        upnlBps: 10000,
        upnlForWithdrawalsBps: 7000,
        cancelOrderBps: 7000,
      },
      fundingIntervalSeconds: 3600,
      fundingPeriodSeconds: 28800,
      maxFundingRatePerInterval: 11841,
      openInterestCapBaseLots: "123456789",
      maxLiquidationSizeBaseLots: "12345",
      statsSnapshot: {
        slot: 998,
        slotIndex: 2,
        fundingStartIntervalTimestamp: "100",
        cumulativeFundingRate: "-12345",
        openInterestBaseLots: "88888",
      },
    },
    mark: {
      slot: 998,
      slotIndex: 3,
      symbol: "BTC",
      markPrice: { price: 52123, slot: 997 },
    },
    registry: {
      slot: "999",
      assets: [
        { assetIndex: 101, decimals: 6, symbol: "USDC" },
        {
          assetIndex: 100,
          decimals: 9,
          symbol: "SOL",
          spot: {
            isActive: true,
            perpMarketSymbol: "SOL",
            perpAssetIndex: 0,
            maxPerTraderBalance: "1000",
            maxGlobalBalance: "2000",
            currGlobalBalance: "82",
            minMarginDiscountBps: 2000,
            maxMarginDiscountBps: 2000,
            maxLiquidationDiscountBps: 150,
            minLiquidationSlippageBps: 20,
            maxLiquidationSize: "1000",
          },
        },
      ],
    },
    sol: {
      slot: 999,
      market: {
        symbol: "SOL",
        marketStatus: "active",
        assetId: 0,
        spotPrice: { price: 67.15, slot: 998 },
        markPrice: { price: 66.13, slot: 998 },
      },
    },
    rpc: { jsonrpc: "2.0", id: 1, result: 1000 },
  };
}

type Source = keyof typeof paths;
function fixture(
  override: Partial<Record<Source, Response | Error>> = {},
  data = syntheticResponses(),
) {
  return vi.fn<typeof fetch>(async (input, options) => {
    const url = new URL(String(input));
    const name = (Object.keys(paths) as Source[]).find(
      (key) => paths[key] === url.pathname,
    );
    if (!name) throw new Error("unexpected endpoint");
    expect(options?.credentials).toBe("omit");
    expect(options?.redirect).toBe("error");
    if (name === "rpc") {
      expect(url.hostname).toBe("api.mainnet-beta.solana.com");
      expect(options?.method).toBe("POST");
      expect(JSON.parse(String(options?.body))).toMatchObject({
        method: "getSlot",
      });
    } else {
      expect(url.hostname).toBe("perp-api.phoenix.trade");
      expect(options?.method).toBe("GET");
      if (name === "trader" || name === "twap")
        expect(url.searchParams.get("traderPdaIndex")).toBe("0");
    }
    const response = override[name];
    if (response instanceof Error) throw response;
    return response ?? Response.json(data[name]);
  });
}

describe("Phoenix-reported trader observation", () => {
  it("returns reported precision and read provenance without querying order or market evidence", async () => {
    const fetch = fixture({
      twap: new Error("Must not query TWAP for the observation"),
    });
    const result = await readPhoenixBtcTraderObservation(authority, { fetch });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({
      account: {
        position: { baseLots: -33n },
        usdc: { value: 9007199254740993n, decimals: 6 },
        phoenixMargin: {
          effectiveCollateral: { value: 1234n, decimals: 6, ui: "0.001234" },
        },
      },
      evidence: {
        kind: "phoenix-reported",
        trader: { slot: 999n, slotIndex: 3 },
        reference: { slot: 1000n, commitment: "processed" },
      },
    });
    expect(result.evidence.trader.readAtMs).toBeGreaterThanOrEqual(
      result.evidence.trader.startedAtMs,
    );
  });

  it("withholds observations when the trader is stale or the processed slot is unavailable", async () => {
    const stale = syntheticResponses();
    stale.trader.slot = 900;
    await expect(
      readPhoenixBtcTraderObservation(authority, { fetch: fixture({}, stale) }),
    ).rejects.toMatchObject({ code: "stale", source: "trader" });
    await expect(
      readPhoenixBtcTraderObservation(authority, {
        fetch: fixture({ rpc: new Response(null, { status: 503 }) }),
      }),
    ).rejects.toMatchObject({ code: "unavailable", source: "Solana getSlot" });
  });
});

describe("public Phoenix snapshot entry point with synthetic inputs", () => {
  it("preserves numeric wire tokens and separates read clocks, source slots and price types", async () => {
    const data = syntheticResponses();
    const account = data.trader.snapshot.subaccounts[0]!;
    account.margin.effectiveCollateral = {
      value: 0,
      decimals: 6,
      ui: "9007199254.740993",
    };
    const preciseMargin = JSON.stringify(data.trader).replace(
      '"value":0',
      '"value":9007199254740993',
    );
    const preciseMark = JSON.stringify(data.mark).replace(
      '"price":52123',
      '"price":5.21234567890123456789e4',
    );
    const result = await readPhoenixBtcSnapshot(authority, {
      fetch: fixture(
        {
          trader: new Response(preciseMargin),
          mark: new Response(preciseMark),
        },
        data,
      ),
    });

    expect(sdkStage).toBe("usdc-top-up");
    expect(result.account.position).toMatchObject({
      symbol: "BTC",
      baseLots: -33n,
      virtualQuoteLots: 9007199254740993n,
    });
    expect(result.account.usdc).toEqual({
      value: 9007199254740993n,
      decimals: 6,
    });
    expect(result.account.sol).toEqual({
      value: 12n,
      decimals: 9,
      maxBalance: 1000n,
    });
    expect(result.account.phoenixMargin.effectiveCollateral).toEqual({
      value: 9007199254740993n,
      decimals: 6,
      ui: "9007199254.740993",
    });
    expect(result.btcMark).toMatchObject({
      usd: { value: 521234567890123456789n, decimals: 16 },
      slot: 997n,
      responseSlot: 998n,
    });
    expect(result.solCollateralIndex).toMatchObject({
      kind: "phoenix-spot-index",
      usd: { value: 6715n, decimals: 2 },
      slot: 998n,
    });
    expect(result.evidence).toMatchObject({
      atomic: false,
      exactParity: false,
      trader: { slot: 999n, slotIndex: 3 },
      reference: { slot: 1000n },
    });
    expect(result.evidence.trader.readAtMs).toBeGreaterThanOrEqual(
      result.evidence.trader.startedAtMs,
    );
    expect(result.evidence.btcMarket).not.toHaveProperty("slot");
  });

  it.each(["", "0OIl", "1".repeat(33), "z".repeat(44), authority + "?index=0"])(
    "rejects invalid authority %s without I/O",
    async (invalid) => {
      const fetcher = fixture();
      await expect(
        readPhoenixBtcSnapshot(invalid, { fetch: fetcher }),
      ).rejects.toMatchObject({ code: "invalid-authority" });
      expect(fetcher).not.toHaveBeenCalled();
    },
  );

  it("distinguishes HTTP absence from an empty cross account", async () => {
    await expect(
      readPhoenixBtcSnapshot(authority, {
        fetch: fixture({ trader: new Response(null, { status: 404 }) }),
      }),
    ).rejects.toMatchObject({ code: "trader-absent" });
    const data = syntheticResponses();
    data.trader.snapshot.subaccounts[0]!.positions = [];
    await expect(
      readPhoenixBtcSnapshot(authority, { fetch: fixture({}, data) }),
    ).rejects.toMatchObject({ code: "empty-position" });
  });

  it.each([
    [
      "isolated position",
      (data: ReturnType<typeof syntheticResponses>) => {
        data.trader.snapshot.subaccounts[0]!.subaccountIndex = 1;
      },
    ],
    [
      "multiple positions",
      (data: ReturnType<typeof syntheticResponses>) => {
        const positions = data.trader.snapshot.subaccounts[0]!.positions;
        positions.push({ ...positions[0]!, symbol: "ETH" });
      },
    ],
    [
      "resting order",
      (data: ReturnType<typeof syntheticResponses>) => {
        data.trader.snapshot.subaccounts[0]!.orders.push({
          symbol: "BTC",
          orders: [{}],
        });
      },
    ],
    [
      "standalone trigger",
      (data: ReturnType<typeof syntheticResponses>) => {
        data.trader.snapshot.subaccounts[0]!.triggers.push({
          stopLossTriggers: [{}],
        });
      },
    ],
    [
      "attached trigger",
      (data: ReturnType<typeof syntheticResponses>) => {
        data.trader.snapshot.subaccounts[0]!.positions[0]!.conditionalTakeProfitTriggers.push(
          {},
        );
      },
    ],
    [
      "spline",
      (data: ReturnType<typeof syntheticResponses>) => {
        data.trader.snapshot.subaccounts[0]!.splines.push({});
      },
    ],
    [
      "TWAP order",
      (data: ReturnType<typeof syntheticResponses>) => {
        data.twap.accounts.push({ order: {} });
      },
    ],
    [
      "funded unsupported collateral",
      (data: ReturnType<typeof syntheticResponses>) => {
        data.trader.snapshot.subaccounts[0]!.spotCollaterals.push({
          symbol: "cbBTC",
          assetIndex: 102,
          balance: "1",
          decimals: 8,
          maxBalance: "1000",
        });
      },
    ],
  ] as const)("rejects %s", async (_label, alter) => {
    const data = syntheticResponses();
    alter(data);
    await expect(
      readPhoenixBtcSnapshot(authority, { fetch: fixture({}, data) }),
    ).rejects.toMatchObject({ code: "unsupported-account" });
  });

  it.each([
    [
      "mark update",
      "BTC mark",
      (d: ReturnType<typeof syntheticResponses>) => {
        d.mark.markPrice.slot = 967;
      },
    ],
    [
      "SOL spot update",
      "SOL collateral index",
      (d: ReturnType<typeof syntheticResponses>) => {
        d.sol.market.spotPrice.slot = 967;
      },
    ],
    [
      "TWAP envelope",
      "TWAP",
      (d: ReturnType<typeof syntheticResponses>) => {
        d.twap.slot = 935;
      },
    ],
    [
      "trader envelope",
      "trader",
      (d: ReturnType<typeof syntheticResponses>) => {
        d.trader.slot = 935;
      },
    ],
    [
      "registry envelope",
      "collateral registry",
      (d: ReturnType<typeof syntheticResponses>) => {
        d.registry.slot = "935";
      },
    ],
    [
      "future price evidence",
      "BTC mark",
      (d: ReturnType<typeof syntheticResponses>) => {
        d.mark.slot = 1010;
        d.mark.markPrice.slot = 1009;
      },
    ],
  ] as const)(
    "rejects %s outside freshness bounds",
    async (_label, source, alter) => {
      const data = syntheticResponses();
      alter(data);
      await expect(
        readPhoenixBtcSnapshot(authority, { fetch: fixture({}, data) }),
      ).rejects.toMatchObject({ code: "stale", source });
    },
  );

  it("fails closed for missing SOL index despite a SOL perp mark", async () => {
    const data = syntheticResponses();
    const { spotPrice: _spot, ...market } = data.sol.market;
    expect(_spot.price).toBe(67.15);
    await expect(
      readPhoenixBtcSnapshot(authority, {
        fetch: fixture({ sol: Response.json({ ...data.sol, market }) }, data),
      }),
    ).rejects.toMatchObject({
      code: "invalid-response",
      source: "SOL collateral index",
    });
  });

  it("fails closed for missing SOL balance or a margin token inconsistent with its UI", async () => {
    const data = syntheticResponses();
    const account = data.trader.snapshot.subaccounts[0]!;
    const balance = account.spotCollaterals.pop()!;
    await expect(
      readPhoenixBtcSnapshot(authority, { fetch: fixture({}, data) }),
    ).rejects.toMatchObject({ code: "invalid-response", source: "trader" });
    account.spotCollaterals.push(balance);
    account.margin.effectiveCollateral = {
      value: 4321,
      decimals: 6,
      ui: "0.001234",
    };
    await expect(
      readPhoenixBtcSnapshot(authority, { fetch: fixture({}, data) }),
    ).rejects.toMatchObject({ code: "invalid-response", source: "trader" });
  });

  it.each([
    ["mark", new Response(null, { status: 503 })],
    ["registry", new Response(null, { status: 429 })],
    ["trader", new DOMException("timeout", "TimeoutError")],
    ["rpc", Response.json({ jsonrpc: "2.0", id: 1, error: { code: -32000 } })],
  ] as const)("fails closed for a %s outage", async (source, response) => {
    const call = readPhoenixBtcSnapshot(authority, {
      fetch: fixture({ [source]: response }),
    });
    await expect(call).rejects.toBeInstanceOf(PhoenixReadError);
    await expect(call).rejects.toMatchObject({ code: "unavailable" });
  });
});
