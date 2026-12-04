import { describe, expect, it } from "vitest";

import {
  maxStressPoints,
  reverseStress,
  type ControlledStressInputs,
  type StressPath,
  type StressSource,
} from "../index.js";

const maxTicks = (1n << 63n) - 1n;

function portfolio(): ControlledStressInputs {
  return {
    usdcQuoteLots: 11n,
    baseLots: 1n,
    virtualQuoteLots: -995n,
    unsettledFundingQuoteLots: -4n,
    markTicks: 100n,
    btc: {
      tickSize: 10n,
      baseLotsDecimals: 4,
      leverageTiers: [
        { maxSizeBaseLots: 100n, maxLeverage: { value: 10n, decimals: 0 } },
      ],
      maintenanceBps: 5000,
      positivePnlBps: 5000,
    },
    sol: {
      nativeBalance: 1_000_000_001n,
      indexTicks: 100n,
      tickSize: 1n,
      baseLotsDecimals: 0,
      maxGlobalBalance: 10_000_000_000n,
      minMarginDiscountBps: 2000,
      maxMarginDiscountBps: 2000,
    },
  };
}

function quoteOnly(baseLots: bigint): ControlledStressInputs {
  return {
    ...portfolio(),
    usdcQuoteLots: 100n,
    baseLots,
    virtualQuoteLots: -1000n * baseLots,
    unsettledFundingQuoteLots: 0n,
    sol: null,
  };
}

const solPath = {
  kind: "bps-grid",
  axis: "sol-index",
  endBps: -8000,
  stepBps: 1000,
} as const;
const btcDown = {
  kind: "tick-grid",
  axis: "btc-mark",
  stepTicks: 1n,
  endTicks: 90n,
} as const;
const btcUp = { ...btcDown, endTicks: 110n };

function simulate(inputs: ControlledStressInputs, path: StressPath) {
  return reverseStress({ kind: "controlled", inputs }, path);
}

describe("exported reverse stress solver using controlled inputs", () => {
  it("finds the first strict SOL-only breach and keeps equality as the prior point", () => {
    const inputs = portfolio();
    const before = structuredClone(inputs);
    const result = simulate(inputs, solPath);
    expect(result.status).toBe("first-breach");
    if (result.status !== "first-breach") throw new Error(result.status);

    expect(result).toMatchObject({
      provenance: { kind: "controlled" },
      assumptions: {
        hypothetical: true,
        exactParity: false,
        quoteDecimals: 6,
        shockedPrices: ["sol-index"],
        inputsAtBaseline: before,
      },
      range: {
        pointCount: 9,
        btcMarkTicks: { min: 100n, max: 100n },
        solIndexTicks: { min: 20n, max: 100n },
      },
      baseline: {
        index: 0,
        shockBps: 0,
        margin: { maintenanceBufferQuoteLots: 40n },
      },
      previous: {
        index: 5,
        btcMarkTicks: 100n,
        solIndexTicks: 50n,
        shockBps: -5000,
        margin: { maintenanceBufferQuoteLots: 0n, belowMaintenance: false },
      },
      firstBreach: {
        index: 6,
        btcMarkTicks: 100n,
        solIndexTicks: 40n,
        shockBps: -6000,
        margin: {
          maintenanceBufferQuoteLots: -8n,
          belowMaintenance: true,
          solNotionalQuoteLots: 40n,
          unrealizedPnlQuoteLots: 5n,
          initialMarginQuoteLots: 100n,
        },
      },
      end: { index: 8, margin: { maintenanceBufferQuoteLots: -24n } },
    });
    const { attribution, changeFromBaseline } = result.firstBreach;
    expect(attribution).toEqual({
      usdcBalanceQuoteLots: 11n,
      discountedSolQuoteLots: 32n,
      discountedBtcPnlQuoteLots: 3n,
      unsettledFundingQuoteLots: -4n,
      maintenanceQuoteLots: -50n,
    });
    expect(
      Object.values(attribution).reduce(
        (total, quoteLots) => total + quoteLots,
        0n,
      ),
    ).toBe(-8n);
    expect(changeFromBaseline).toEqual({
      usdcBalanceQuoteLots: 0n,
      discountedSolQuoteLots: -48n,
      discountedBtcPnlQuoteLots: 0n,
      unsettledFundingQuoteLots: 0n,
      maintenanceQuoteLots: 0n,
      bufferQuoteLots: -48n,
    });
    expect(inputs).toEqual(before);
    expect(result.assumptions.inputsAtBaseline).not.toBe(inputs);
    expect(simulate(inputs, solPath)).toEqual(result);
  });

  it("agrees with an enumerated exact SOL boundary across small signed quote balances", () => {
    const descendingTicks = Array.from({ length: 100 }, (_, index) =>
      BigInt(100 - index),
    );
    for (let balance = -31n; balance <= 20n; balance += 1n) {
      const cushion = (ticks: bigint) => balance - 51n + (ticks * 8n) / 10n;
      const firstIndex = descendingTicks.findIndex(
        (ticks) => cushion(ticks) < 0n,
      );
      const result = simulate(
        { ...portfolio(), usdcQuoteLots: balance },
        {
          kind: "tick-grid",
          axis: "sol-index",
          endTicks: 1n,
          stepTicks: 1n,
        },
      );
      if (firstIndex < 0) {
        expect(result.status).toBe("no-crossing");
      } else {
        const tick = descendingTicks[firstIndex]!;
        expect(result).toMatchObject({
          status: firstIndex === 0 ? "already-below" : "first-breach",
          firstBreach: {
            index: firstIndex,
            solIndexTicks: tick,
            margin: { maintenanceBufferQuoteLots: cushion(tick) },
          },
          previous:
            firstIndex === 0
              ? null
              : {
                  solIndexTicks: tick + 1n,
                  margin: { maintenanceBufferQuoteLots: cushion(tick + 1n) },
                },
        });
      }
    }
  });

  it("recalculates both rounded SOL contributions instead of scaling the baseline discount", () => {
    const inputs = portfolio();
    inputs.sol!.nativeBalance = 1_020_000_000n;
    inputs.sol!.minMarginDiscountBps = 1500;
    inputs.sol!.maxMarginDiscountBps = 5500;
    const result = simulate(inputs, {
      kind: "tick-grid",
      axis: "sol-index",
      endTicks: 48n,
      stepTicks: 1n,
    });
    expect(result.status).toBe("first-breach");
    if (result.status !== "first-breach") throw new Error(result.status);
    expect(result.baseline.margin.discountedSolQuoteLots).toBe(82n);
    expect(result.previous).toMatchObject({
      solIndexTicks: 50n,
      margin: { solNotionalQuoteLots: 51n, discountedSolQuoteLots: 41n },
    });
    expect(result.firstBreach).toMatchObject({
      solIndexTicks: 49n,
      margin: {
        solNotionalQuoteLots: 49n,
        discountedSolQuoteLots: 39n,
        maintenanceBufferQuoteLots: -1n,
      },
    });
  });

  it.each([
    ["long down", 1n, btcDown, 94n, 95n, -60n, -7n],
    ["short up", -1n, btcUp, 105n, 104n, -50n, -2n],
  ] as const)(
    "uses position signs and market rounding on %s",
    (_name, size, path, breach, previous, pnl, buffer) => {
      const result = simulate(quoteOnly(size), path);
      expect(result).toMatchObject({
        status: "first-breach",
        assumptions: { shockedPrices: ["btc-mark"] },
        firstBreach: {
          btcMarkTicks: breach,
          solIndexTicks: null,
          margin: {
            unrealizedPnlQuoteLots: pnl,
            maintenanceBufferQuoteLots: buffer,
          },
        },
        previous: {
          btcMarkTicks: previous,
          margin: { belowMaintenance: false },
        },
      });
    },
  );

  it.each([
    [1n, btcUp],
    [-1n, btcDown],
  ] as const)(
    "reports no crossing on a favorable BTC path for %s",
    (baseLots, path) => {
      const result = simulate(quoteOnly(baseLots), path);
      expect(result).toMatchObject({
        status: "no-crossing",
        firstBreach: null,
        previous: null,
        end: {
          margin: {
            unrealizedPnlQuoteLots: 100n,
            discountedUnrealizedPnlQuoteLots: 50n,
          },
        },
      });
    },
  );

  it("preserves first-crossing order on a combined path that recovers and crosses again", () => {
    const result = simulate(portfolio(), {
      kind: "combined-ticks",
      points: [
        { btcMarkTicks: 100n, solIndexTicks: 40n },
        { btcMarkTicks: 101n, solIndexTicks: 120n },
        { btcMarkTicks: 97n, solIndexTicks: 55n },
        { btcMarkTicks: 100n, solIndexTicks: 130n },
      ],
    });
    expect(result).toMatchObject({
      status: "first-breach",
      assumptions: { shockedPrices: ["btc-mark", "sol-index"] },
      range: {
        pointCount: 5,
        btcMarkTicks: { min: 97n, max: 101n },
        solIndexTicks: { min: 40n, max: 130n },
      },
      firstBreach: { index: 1, margin: { maintenanceBufferQuoteLots: -8n } },
      previous: { index: 0 },
      end: {
        index: 4,
        margin: { maintenanceBufferQuoteLots: 64n, belowMaintenance: false },
      },
    });
  });

  it("recomputes combined contributions when BTC crosses a PnL sign boundary", () => {
    const result = simulate(portfolio(), {
      kind: "combined-ticks",
      points: [{ btcMarkTicks: 99n, solIndexTicks: 55n }],
    });
    expect(result).toMatchObject({
      status: "first-breach",
      firstBreach: {
        margin: {
          signedPositionValueQuoteLots: 990n,
          unrealizedPnlQuoteLots: -5n,
          initialMarginQuoteLots: 99n,
        },
        changeFromBaseline: {
          discountedSolQuoteLots: -36n,
          discountedBtcPnlQuoteLots: -8n,
          maintenanceQuoteLots: 1n,
          bufferQuoteLots: -43n,
        },
      },
    });
  });

  it("distinguishes an already-below baseline and a path ending exactly at equality", () => {
    const below = simulate(
      { ...portfolio(), usdcQuoteLots: -30n },
      { ...solPath, endBps: 1000 },
    );
    expect(below).toMatchObject({
      status: "already-below",
      firstBreach: { index: 0, margin: { maintenanceBufferQuoteLots: -1n } },
      previous: null,
      end: { margin: { belowMaintenance: false } },
    });
    expect(simulate(portfolio(), { ...solPath, endBps: -5000 })).toMatchObject({
      status: "no-crossing",
      firstBreach: null,
      previous: null,
      end: {
        margin: { maintenanceBufferQuoteLots: 0n, belowMaintenance: false },
      },
    });
  });

  it("rounds positive absolute tick targets half-up, including downward ties and repeated ticks", () => {
    const inputs = { ...quoteOnly(1n), markTicks: 3n, virtualQuoteLots: -30n };
    const make = (endBps: number) =>
      simulate(inputs, {
        kind: "bps-grid",
        axis: "btc-mark",
        endBps,
        stepBps: 5000,
      });
    expect(make(-5000)).toMatchObject({
      end: { btcMarkTicks: 2n, shockBps: -5000 },
    });
    expect(make(5000)).toMatchObject({
      end: { btcMarkTicks: 5n, shockBps: 5000 },
    });
    expect(
      simulate(inputs, {
        kind: "bps-grid",
        axis: "btc-mark",
        endBps: -2,
        stepBps: 1,
      }),
    ).toMatchObject({
      status: "no-crossing",
      range: { pointCount: 3, btcMarkTicks: { min: 3n, max: 3n } },
    });
  });

  it("enforces the point budget for both grids before evaluating", () => {
    const bps = (endBps: number) =>
      simulate(quoteOnly(-1n), {
        kind: "bps-grid",
        axis: "btc-mark",
        endBps,
        stepBps: 1,
      });
    const ticks = (endTicks: bigint) =>
      simulate(quoteOnly(-1n), { ...btcUp, endTicks });
    expect(bps(maxStressPoints - 1)).toMatchObject({
      range: { pointCount: maxStressPoints },
    });
    expect(ticks(100n + BigInt(maxStressPoints - 1))).toMatchObject({
      range: { pointCount: maxStressPoints },
    });
    expect(bps(maxStressPoints)).toMatchObject({
      status: "invalid",
      pointIndex: null,
    });
    expect(ticks(maxTicks)).toMatchObject({
      status: "invalid",
      pointIndex: null,
    });
    expect(
      simulate(portfolio(), {
        kind: "combined-ticks",
        points: Array(maxStressPoints).fill({
          btcMarkTicks: 100n,
          solIndexTicks: 100n,
        }),
      }),
    ).toMatchObject({ status: "invalid", pointIndex: null });
  });

  it.each([
    { ...solPath, endBps: 0 },
    { ...solPath, endBps: -10000 },
    { ...solPath, endBps: 10001 },
    { ...solPath, stepBps: 2.5 },
    { ...solPath, stepBps: -1000 },
    { ...solPath, stepBps: 0 },
    { ...solPath, stepBps: 3000 },
    { ...btcDown, endTicks: 100n },
    { ...btcDown, stepTicks: 3n },
    { ...btcDown, stepTicks: 0n },
    { ...btcDown, endTicks: 0n },
    { kind: "combined-ticks", points: [] },
    { kind: "combined-ticks", points: [{ btcMarkTicks: 100n }] },
    { ...solPath, axis: "sol-perp-mark" },
  ])("rejects an invalid or incoherent grid at index %#", (path) => {
    expect(simulate(portfolio(), path as StressPath)).toMatchObject({
      status: "invalid",
    });
  });

  it("rejects numeric overflow and scans even after the first crossing", () => {
    expect(
      simulate(portfolio(), {
        kind: "combined-ticks",
        points: [
          { btcMarkTicks: 100n, solIndexTicks: 40n },
          { btcMarkTicks: maxTicks, solIndexTicks: 99n },
        ],
      }),
    ).toMatchObject({
      status: "unsupported",
      pointIndex: 2,
      reason: expect.stringContaining("quote-lot"),
    });
    expect(
      simulate(
        { ...portfolio(), markTicks: 1n },
        { ...solPath, axis: "btc-mark" },
      ),
    ).toMatchObject({
      status: "unsupported",
      pointIndex: 6,
      reason: expect.stringContaining("tick range"),
    });
    const high = {
      ...quoteOnly(1n),
      markTicks: maxTicks,
      virtualQuoteLots: -maxTicks,
    };
    high.btc.tickSize = 1n;
    expect(
      simulate(high, {
        kind: "bps-grid",
        axis: "btc-mark",
        endBps: 1,
        stepBps: 1,
      }),
    ).toMatchObject({
      status: "unsupported",
      pointIndex: 1,
      reason: expect.stringContaining("tick range"),
    });
  });

  it("rejects unsupported portfolios and unknown state instead of ignoring fields", () => {
    expect(simulate(quoteOnly(1n), solPath)).toMatchObject({
      status: "unsupported",
      reason: expect.stringContaining("native SOL"),
    });
    expect(simulate({ ...portfolio(), baseLots: 0n }, solPath)).toMatchObject({
      status: "unsupported",
      pointIndex: 0,
    });
    expect(
      simulate({ ...portfolio(), usdcQuoteLots: maxTicks + 1n }, solPath),
    ).toMatchObject({ status: "unsupported", pointIndex: null });
    expect(
      simulate(
        { ...portfolio(), orders: [] } as ControlledStressInputs,
        solPath,
      ),
    ).toMatchObject({ status: "unsupported" });
    const unsupportedCurve = portfolio();
    unsupportedCurve.sol!.maxMarginDiscountBps = 1000;
    expect(simulate(unsupportedCurve, solPath)).toMatchObject({
      status: "unsupported",
      pointIndex: 0,
    });
    expect(
      reverseStress({ kind: "observed" } as unknown as StressSource, solPath),
    ).toMatchObject({ status: "unsupported" });
  });
});
