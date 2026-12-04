import { describe, expect, it } from "vitest";

import {
  maxStressPoints,
  replayCollateralTwin,
  reverseStress,
  runCollateralTwin,
  type CollateralTwinPath,
  type CollateralTwinSource,
  type ControlledStressInputs,
} from "../index.js";

const path = {
  kind: "bps-grid",
  axis: "sol-index",
  stepBps: 100,
  endBps: -800,
} as const;
const maxSigned = (1n << 63n) - 1n;

function controlled(): CollateralTwinSource {
  return {
    kind: "controlled",
    inputs: {
      usdcQuoteLots: 1_642_197n,
      baseLots: -33n,
      virtualQuoteLots: 169_658_323n,
      unsettledFundingQuoteLots: -31n,
      markTicks: 51_575n,
      btc: {
        tickSize: 100n,
        baseLotsDecimals: 4,
        leverageTiers: [
          {
            maxSizeBaseLots: 7_350_672n,
            maxLeverage: { value: 40n, decimals: 0 },
          },
        ],
        maintenanceBps: 5_000,
        positivePnlBps: 10_000,
      },
      sol: {
        indexTicks: 6_740n,
        nativeBalance: 20_000_000n,
        tickSize: 100n,
        baseLotsDecimals: 2,
        maxGlobalBalance: 50_000_000_000_000n,
        minMarginDiscountBps: 2_000,
        maxMarginDiscountBps: 2_000,
      },
    },
  };
}

function evidence(source = controlled(), shock: CollateralTwinPath = path) {
  const result = runCollateralTwin(source, shock);
  if ("reason" in result) throw new Error(result.reason);
  return result;
}

describe("Collateral Twin public entry points with controlled inputs", () => {
  it("matches baseline margin exactly and shows divergence on a modest SOL-only shock", () => {
    const source = controlled();
    const original = structuredClone(source);
    const { status, origin, report } = evidence(source);
    expect(status).toBe("diverged");
    expect(origin).toBe("generated");
    expect(report).toMatchObject({
      format: "marginbreak.collateral-twin",
      version: 1,
      provenance: {
        reference: "controlled",
        twin: "hypothetical",
        exactParity: false,
      },
      inputs: {
        baseLots: "-33",
        virtualQuoteLots: "169658323",
        markTicks: "51575",
        unsettledFundingQuoteLots: "-31",
        usdcQuoteLots: "1642197",
      },
      summary: {
        sourceUsdcQuoteLots: "1642197",
        addedUsdcQuoteLots: "1078400",
        equalBaseline: {
          effectiveCollateralQuoteLots: "2181389",
          maintenanceMarginQuoteLots: "2127469",
          cushionQuoteLots: "53920",
        },
        reference: {
          previous: {
            index: 5,
            solIndexTicks: "6403",
            shockBps: -500,
            discountedSolQuoteLots: "1024480",
            cushionQuoteLots: "0",
          },
          firstBreach: {
            index: 6,
            solIndexTicks: "6336",
            shockBps: -600,
            discountedSolQuoteLots: "1013760",
            cushionQuoteLots: "-10720",
          },
          end: {
            index: 8,
            solIndexTicks: "6201",
            shockBps: -800,
            cushionQuoteLots: "-32320",
          },
        },
        twin: {
          usdcQuoteLots: "2720597",
          constantAlongGrid: true,
          firstBreach: null,
          end: { cushionQuoteLots: "53920" },
        },
      },
    });
    expect(report.grid).toEqual([
      [0, "6740"],
      [-100, "6673"],
      [-200, "6605"],
      [-300, "6538"],
      [-400, "6470"],
      [-500, "6403"],
      [-600, "6336"],
      [-700, "6268"],
      [-800, "6201"],
    ]);
    expect(source).toEqual(original);

    const ref = reverseStress(source, path);
    const twin = reverseStress(
      {
        kind: "controlled",
        inputs: {
          ...source.inputs,
          sol: null,
          usdcQuoteLots: BigInt(report.summary.twin.usdcQuoteLots),
        },
      },
      { kind: "tick-grid", axis: "btc-mark", endTicks: 51_576n, stepTicks: 1n },
    );
    if ("reason" in ref || "reason" in twin)
      throw new Error("baseline check failed");
    expect(twin.baseline.margin).toMatchObject({
      markTicks: ref.baseline.margin.markTicks,
      signedPositionValueQuoteLots:
        ref.baseline.margin.signedPositionValueQuoteLots,
      unrealizedPnlQuoteLots: ref.baseline.margin.unrealizedPnlQuoteLots,
      unsettledFundingQuoteLots: -31n,
      effectiveCollateralQuoteLots:
        ref.baseline.margin.effectiveCollateralQuoteLots,
      maintenanceMarginQuoteLots:
        ref.baseline.margin.maintenanceMarginQuoteLots,
      maintenanceBufferQuoteLots:
        ref.baseline.margin.maintenanceBufferQuoteLots,
    });
  });

  it("validates a complete no-divergence comparison through exact equality", () => {
    const result = evidence(controlled(), { ...path, endBps: -500 });
    expect(result).toMatchObject({
      status: "no-divergence",
      report: {
        summary: {
          reference: {
            firstBreach: null,
            previous: null,
            end: { cushionQuoteLots: "0" },
          },
          twin: { firstBreach: null, end: { cushionQuoteLots: "53920" } },
        },
      },
    });
  });

  it("supports an all-SOL starting allocation and retains any representable original quote balance", () => {
    const source = controlled();
    source.inputs.usdcQuoteLots = 0n;
    source.inputs.sol!.nativeBalance = 60_000_000n;
    const result = evidence(source, { ...path, endBps: -2000 });
    expect(result).toMatchObject({
      status: "diverged",
      report: {
        summary: {
          sourceUsdcQuoteLots: "0",
          addedUsdcQuoteLots: "3235200",
          twin: { usdcQuoteLots: "3235200" },
        },
      },
    });
  });

  it("distinguishes absent or zero SOL from a nonzero balance whose discounted value rounds to zero", () => {
    const source = controlled();
    source.inputs.usdcQuoteLots = 2_700_000n;
    source.inputs.sol!.nativeBalance = 1n;
    const dust = evidence(source);
    expect(dust).toMatchObject({
      status: "no-divergence",
      report: {
        summary: {
          addedUsdcQuoteLots: "0",
          twin: { usdcQuoteLots: "2700000", constantAlongGrid: true },
        },
      },
    });
    source.inputs.sol!.nativeBalance = 0n;
    expect(runCollateralTwin(source, path)).toMatchObject({
      status: "unsupported",
    });
    source.inputs.sol = null;
    expect(runCollateralTwin(source, path)).toMatchObject({
      status: "unsupported",
    });
  });

  it("keeps quote lots exact beyond safe Number precision and fails if the twin leaves the signed range", () => {
    const source = controlled();
    source.inputs.usdcQuoteLots = 9_007_199_254_740_993n;
    const large = evidence(source);
    expect(large.report.summary.twin.usdcQuoteLots).toBe("9007199255819393");
    expect(replayCollateralTwin(large.json)).toMatchObject({
      status: "no-divergence",
      origin: "replayed",
      json: large.json,
    });

    source.inputs.usdcQuoteLots = maxSigned - 600_000n;
    expect(reverseStress(source, path).status).toBe("no-crossing");
    expect(runCollateralTwin(source, path)).toMatchObject({
      status: "unsupported",
      pointIndex: 0,
      reason: expect.stringContaining("quote-lot range"),
    });
  });

  it("rejects a baseline already below maintenance and paths outside the controlled SOL scope", () => {
    const source = controlled();
    source.inputs.usdcQuoteLots = 0n;
    expect(runCollateralTwin(source, path)).toMatchObject({
      status: "unsupported",
      reason: expect.stringContaining("starts below"),
    });
    expect(
      runCollateralTwin(
        { kind: "checked-baseline" } as unknown as CollateralTwinSource,
        path,
      ),
    ).toMatchObject({ status: "unsupported" });
    expect(
      runCollateralTwin(controlled(), { ...path, endBps: 800 }),
    ).toMatchObject({ status: "unsupported" });
    expect(
      runCollateralTwin(controlled(), {
        ...path,
        axis: "btc-mark",
      } as unknown as CollateralTwinPath),
    ).toMatchObject({ status: "unsupported" });
    expect(
      runCollateralTwin(controlled(), { ...path, stepBps: 0 }),
    ).toMatchObject({ status: "invalid" });
  });

  it("exports deterministic bytes and replays the exact ordered BPS or integer tick grid", () => {
    const bps = evidence();
    expect(bps.json).toBe(evidence().json);
    expect(bps.json).toBe(JSON.stringify(bps.report));
    expect(replayCollateralTwin(bps.json)).toEqual({
      ...bps,
      origin: "replayed",
    });
    const ticks = evidence(controlled(), {
      kind: "tick-grid",
      axis: "sol-index",
      endTicks: 6300n,
      stepTicks: 110n,
    });
    expect(ticks.report.grid).toEqual([
      [null, "6740"],
      [null, "6630"],
      [null, "6520"],
      [null, "6410"],
      [null, "6300"],
    ]);
    expect(ticks.report.path).toEqual({
      kind: "tick-grid",
      axis: "sol-index",
      endTicks: "6300",
      stepTicks: "110",
    });
    expect(replayCollateralTwin(ticks.json)).toEqual({
      ...ticks,
      origin: "replayed",
    });
  });

  it("round-trips a report at the scenario point limit", () => {
    const bounded = evidence(controlled(), {
      ...path,
      stepBps: 1,
      endBps: -(maxStressPoints - 1),
    });
    expect(bounded.report.grid).toHaveLength(maxStressPoints);
    expect(replayCollateralTwin(bounded.json)).toEqual({
      ...bounded,
      origin: "replayed",
    });
  });

  it("rejects malformed, noncanonical, contradictory or reordered evidence", () => {
    const { json, report } = evidence();
    const variants = [
      "not-json",
      "",
      "0".repeat(64_001),
      json + "\n",
      json.replace('"version":1', '"version":1,"version":1'),
      json.replace('"baseLots":"-33"', '"baseLots":-33'),
      json.replace('"baseLots":"-33"', '"baseLots":"-033"'),
      json.replace('"baseLots":"-33"', '"baseLots":"-32"'),
      json.replace('"reference":"controlled"', '"reference":"live"'),
      json.replace('"exactParity":false', '"exactParity":true'),
      json.replace(
        '"addedUsdcQuoteLots":"1078400"',
        '"addedUsdcQuoteLots":"1078401"',
      ),
      json.replace('"cushionQuoteLots":"-10720"', '"cushionQuoteLots":"0"'),
      JSON.stringify({ ...report, grid: report.grid.slice().reverse() }),
      JSON.stringify({ ...report, grid: report.grid.slice(0, -1) }),
      JSON.stringify({
        ...report,
        grid: [[0, "6741"], ...report.grid.slice(1)],
      }),
      JSON.stringify({ extra: false, ...report }),
    ];
    for (const modified of variants) {
      expect(replayCollateralTwin(modified)).toMatchObject({
        status: "invalid",
      });
    }
    expect(
      replayCollateralTwin(json.replace('"version":1', '"version":2')),
    ).toMatchObject({ status: "unsupported" });
    expect(
      replayCollateralTwin(
        json.replace(
          '"model":"phoenix-position-margin-ticks-v1"',
          '"model":"unknown"',
        ),
      ),
    ).toMatchObject({ status: "unsupported" });
  });

  it("rejects null and missing leverage terms in report inputs", () => {
    const { report } = evidence();
    for (const tiers of [[null], [{ maxSizeBaseLots: "7350672" }]]) {
      const broken = {
        ...report,
        inputs: {
          ...report.inputs,
          btc: { ...report.inputs.btc, leverageTiers: tiers },
        },
      };
      expect(replayCollateralTwin(JSON.stringify(broken))).toMatchObject({
        status: "invalid",
      });
    }
  });

  it("rejects controlled sparse or undefined leverage tier rows before valuation", () => {
    const source = controlled();
    const tier = source.inputs.btc.leverageTiers[0]!;
    const sparse = new Array<typeof tier>(2);
    sparse[1] = tier;
    const trailingHole = new Array<typeof tier>(2);
    trailingHole[0] = tier;
    const missing = [
      undefined,
      tier,
    ] as unknown as ControlledStressInputs["btc"]["leverageTiers"];
    for (const leverageTiers of [sparse, trailingHole, missing]) {
      const broken = {
        ...source,
        inputs: {
          ...source.inputs,
          markTicks: maxSigned,
          btc: { ...source.inputs.btc, leverageTiers },
        },
      };
      expect(reverseStress(broken, path)).toMatchObject({
        status: "invalid",
        pointIndex: null,
        reason: expect.stringContaining("missing element"),
      });
      expect(runCollateralTwin(broken, path)).toMatchObject({
        status: "invalid",
        pointIndex: null,
        reason: expect.stringContaining("missing element"),
      });
    }
  });
});
