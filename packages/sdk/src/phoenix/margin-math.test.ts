import { describe, expect, it } from "vitest";

import { computeMargin, type MarginInputs } from "./margin-math.js";

function controlledInputs(): MarginInputs {
  return {
    usdcQuoteLots: 9n,
    baseLots: 3n,
    virtualQuoteLots: -8n,
    unsettledFundingQuoteLots: -3n,
    mark: { value: 25n, decimals: 7 },
    btc: {
      tickSize: 1n,
      baseLotsDecimals: 0,
      leverageTiers: [
        { maxSizeBaseLots: 100n, maxLeverage: { value: 40n, decimals: 1 } },
      ],
      maintenanceBps: 5000,
      positivePnlBps: 5000,
    },
    sol: null,
  };
}

describe("deterministic position-only Phoenix margin with controlled values", () => {
  it("uses half-up tick conversion, ceiling initial margin, and floors its maintenance factor", () => {
    expect(computeMargin(controlledInputs())).toMatchObject({
      markTicks: 3n,
      signedPositionValueQuoteLots: 9n,
      initialMarginQuoteLots: 3n,
      maintenanceMarginQuoteLots: 1n,
      unrealizedPnlQuoteLots: 1n,
      discountedUnrealizedPnlQuoteLots: 1n,
      unsettledFundingQuoteLots: -3n,
      effectiveCollateralQuoteLots: 7n,
    });
  });

  it("takes short losses at full value and applies a funding credit once", () => {
    const result = computeMargin({
      ...controlledInputs(),
      baseLots: -3n,
      virtualQuoteLots: 8n,
      unsettledFundingQuoteLots: 2n,
    });
    expect(result).toMatchObject({
      signedPositionValueQuoteLots: -9n,
      unrealizedPnlQuoteLots: -1n,
      discountedUnrealizedPnlQuoteLots: -1n,
      unsettledFundingQuoteLots: 2n,
      effectiveCollateralQuoteLots: 10n,
    });
  });

  it("adds only discounted SOL to effective collateral with the index and two floors", () => {
    const input = controlledInputs();
    const spot = {
      nativeBalance: 1_000_000_019n,
      index: { value: 67_395n, decimals: 3 },
      tickSize: 100n,
      baseLotsDecimals: 2,
      maxGlobalBalance: 50_000_000_000_000n,
      minMarginDiscountBps: 2000,
      maxMarginDiscountBps: 2000,
    };
    expect(computeMargin({ ...input, sol: spot })).toMatchObject({
      solNotionalQuoteLots: 67_400_001n,
      discountedSolQuoteLots: 53_920_000n,
      effectiveCollateralQuoteLots: 53_920_007n,
      maintenanceMarginQuoteLots: 1n,
    });
    expect(() =>
      computeMargin({
        ...input,
        sol: { ...spot, index: { value: 0n, decimals: 0 } },
      }),
    ).toThrow("price and tick size must be positive");
    expect(() =>
      computeMargin({ ...input, sol: { ...spot, maxMarginDiscountBps: 1999 } }),
    ).toThrow("invalid SOL discount curve");
  });

  it("interpolates integer leverage before the maintenance multiplier", () => {
    const input = controlledInputs();
    input.baseLots = 7n;
    input.btc.leverageTiers = [
      { maxSizeBaseLots: 5n, maxLeverage: { value: 8n, decimals: 0 } },
      { maxSizeBaseLots: 9n, maxLeverage: { value: 4n, decimals: 0 } },
    ];
    expect(computeMargin(input)).toMatchObject({
      initialMarginQuoteLots: 4n,
      maintenanceMarginQuoteLots: 2n,
    });
  });

  it("keeps large signed values exact and rejects unsupported scale, range and fractional leverage", () => {
    const input = controlledInputs();
    expect(
      computeMargin({ ...input, usdcQuoteLots: 9007199254740993n })
        .effectiveCollateralQuoteLots,
    ).toBe(9007199254740991n);
    expect(() => computeMargin({ ...input, usdcQuoteLots: 1n << 63n })).toThrow(
      "outside signed quote-lot range",
    );
    expect(() =>
      computeMargin({ ...input, mark: { value: 25n, decimals: 31 } }),
    ).toThrow("unsupported fixed-point scale");
    input.btc.leverageTiers = [
      { maxSizeBaseLots: 10n, maxLeverage: { value: 15n, decimals: 1 } },
    ];
    expect(() => computeMargin(input)).toThrow("unsupported leverage tier");
  });

  it("uses a strict negative maintenance buffer for breach groundwork", () => {
    const input = controlledInputs();
    expect(computeMargin({ ...input, usdcQuoteLots: 3n })).toMatchObject({
      maintenanceBufferQuoteLots: 0n,
      belowMaintenance: false,
    });
    expect(computeMargin({ ...input, usdcQuoteLots: 2n })).toMatchObject({
      maintenanceBufferQuoteLots: -1n,
      belowMaintenance: true,
    });
    expect(
      computeMargin({
        ...input,
        usdcQuoteLots: 2n,
        btc: { ...input.btc, maintenanceBps: 0 },
      }),
    ).toMatchObject({
      effectiveCollateralQuoteLots: 0n,
      maintenanceBufferQuoteLots: 0n,
      belowMaintenance: false,
    });
    expect(computeMargin({ ...input, usdcQuoteLots: 4n })).toMatchObject({
      maintenanceBufferQuoteLots: 1n,
      belowMaintenance: false,
    });
  });
});
