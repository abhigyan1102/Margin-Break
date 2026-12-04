import { describe, expect, it } from "vitest";

import {
  calculateUsdcTopUp,
  replayUsdcTopUp,
  runCollateralTwin,
  type ControlledStressInputs,
  type UsdcTopUpRequest,
  type UsdcTopUpTerms,
} from "../index.js";

const maxSigned = (1n << 63n) - 1n;
const path = {
  kind: "bps-grid",
  axis: "sol-index",
  endBps: -800,
  stepBps: 100,
} as const;
const terms: UsdcTopUpTerms = {
  source: "controlled",
  asset: "USDC",
  quoteDecimals: 6,
  availableQuoteLots: 200_000n,
  capQuoteLots: 100_000n,
  fixedCostQuoteLots: 500n,
  feeBps: 25,
  reserve: { value: 50_000_001n, decimals: 9 },
};

function inputs(): ControlledStressInputs {
  return {
    usdcQuoteLots: 1_642_197n,
    baseLots: -33n,
    virtualQuoteLots: 169_658_323n,
    markTicks: 51_575n,
    unsettledFundingQuoteLots: -31n,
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
  };
}

function request(): UsdcTopUpRequest {
  return {
    action: "usdc-top-up",
    source: { kind: "controlled", inputs: inputs(), path },
    targetCushionQuoteLots: 60_000n,
    terms,
  };
}

function report(value = request()) {
  const result = calculateUsdcTopUp(value);
  if ("reason" in result) throw new Error(result.reason);
  return result;
}

describe("public exact hypothetical USDC top-up", () => {
  it("returns zero at exact cushion and reserve equality without charging fixed or variable costs", () => {
    const result = report({
      ...request(),
      source: {
        kind: "controlled",
        inputs: inputs(),
        path: { ...path, endBps: -500 },
      },
      targetCushionQuoteLots: 0n,
      terms: { ...terms, availableQuoteLots: 50_001n, capQuoteLots: 0n },
    });
    expect(result).toMatchObject({
      status: "already-passes",
      report: {
        summary: {
          minimumTopUpQuoteLots: "0",
          reserveQuoteLots: "50001",
          walletRemainingAtRequiredCreditQuoteLots: "50001",
          worstBefore: { index: 5, cushionQuoteLots: "0" },
          worstAfter: { index: 5, cushionQuoteLots: "0" },
          oneLotLess: null,
          costsAtRequiredCredit: {
            debitQuoteLots: "0",
            fixedCostQuoteLots: "0",
            variableFeeQuoteLots: "0",
          },
        },
      },
    });
  });

  it("values every point of a nonmonotonic path and proves a strictly smaller credit fails", () => {
    const result = report({
      ...request(),
      source: {
        kind: "controlled",
        inputs: inputs(),
        path: {
          kind: "combined-ticks",
          points: [
            { btcMarkTicks: 51_575n, solIndexTicks: 6_336n },
            { btcMarkTicks: 51_575n, solIndexTicks: 6_201n },
            { btcMarkTicks: 51_574n, solIndexTicks: 6_740n },
          ],
        },
      },
    });
    expect(result).toMatchObject({
      status: "feasible",
      report: {
        grid: [
          [null, "51575", "6740"],
          [null, "51575", "6336"],
          [null, "51575", "6201"],
          [null, "51574", "6740"],
        ],
        summary: {
          minimumTopUpQuoteLots: "92320",
          postTopUpUsdcQuoteLots: "1734517",
          worstBefore: {
            index: 2,
            cushionQuoteLots: "-32320",
            maintenanceMarginQuoteLots: "2127469",
          },
          worstAfter: {
            index: 2,
            cushionQuoteLots: "60000",
            maintenanceMarginQuoteLots: "2127469",
          },
          oneLotLess: {
            creditQuoteLots: "92319",
            worst: { index: 2, cushionQuoteLots: "59999" },
          },
        },
      },
    });
    expect(replayUsdcTopUp(result.json)).toEqual({
      ...result,
      origin: "replayed",
    });
  });

  it("ceil-rounds the proportional fee and sub-quote-lot reserve and accepts exact budget and cap", () => {
    const result = report({
      ...request(),
      terms: { ...terms, availableQuoteLots: 143_052n, capQuoteLots: 92_320n },
    });
    expect(result).toMatchObject({
      status: "feasible",
      report: {
        summary: {
          limits: [],
          reserveQuoteLots: "50001",
          walletRemainingAtRequiredCreditQuoteLots: "50001",
          costsAtRequiredCredit: {
            debitQuoteLots: "93051",
            fixedCostQuoteLots: "500",
            variableFeeQuoteLots: "231",
          },
        },
      },
    });
    const oneLot = report({
      ...request(),
      targetCushionQuoteLots: 1n,
      source: {
        kind: "controlled",
        inputs: inputs(),
        path: { ...path, endBps: -500 },
      },
      terms: {
        ...terms,
        reserve: { value: 2n, decimals: 5 },
        availableQuoteLots: 522n,
        capQuoteLots: 1n,
        feeBps: 1,
      },
    });
    expect(oneLot).toMatchObject({
      status: "feasible",
      report: {
        summary: {
          minimumTopUpQuoteLots: "1",
          reserveQuoteLots: "20",
          costsAtRequiredCredit: {
            variableFeeQuoteLots: "1",
            debitQuoteLots: "502",
          },
          oneLotLess: {
            creditQuoteLots: "0",
            worst: { cushionQuoteLots: "0" },
          },
        },
      },
    });
  });

  it.each([
    [{ ...terms, capQuoteLots: 92_319n }, ["cap"]],
    [{ ...terms, availableQuoteLots: 143_051n }, ["available-after-reserve"]],
    [
      { ...terms, availableQuoteLots: 143_051n, capQuoteLots: 92_319n },
      ["cap", "available-after-reserve"],
    ],
    [
      { ...terms, availableQuoteLots: 100n, fixedCostQuoteLots: 101n },
      ["available-after-reserve"],
    ],
  ] as const)(
    "reports budget constraints without claiming a feasible result",
    (caseTerms, limits) => {
      const result = report({ ...request(), terms: caseTerms });
      expect(result).toMatchObject({
        status: "infeasible",
        report: {
          summary: {
            limits,
            requiredCreditQuoteLots: "92320",
            minimumTopUpQuoteLots: null,
            worstBefore: { cushionQuoteLots: "-32320" },
            worstAfter: null,
            oneLotLess: null,
          },
        },
      });
      expect(replayUsdcTopUp(result.json)).toEqual({
        ...result,
        origin: "replayed",
      });
    },
  );

  it("rejects a reserve deficit even when no cushion repair is needed", () => {
    expect(
      report({
        ...request(),
        source: {
          kind: "controlled",
          inputs: inputs(),
          path: { ...path, endBps: -500 },
        },
        targetCushionQuoteLots: 0n,
        terms: { ...terms, availableQuoteLots: 50_000n },
      }),
    ).toMatchObject({
      status: "infeasible",
      report: {
        summary: {
          requiredCreditQuoteLots: "0",
          costsAtRequiredCredit: { debitQuoteLots: "0" },
          limits: ["available-after-reserve"],
        },
      },
    });
  });

  it.each([
    [{ ...terms, availableQuoteLots: undefined }, "invalid"],
    [{ ...terms, availableQuoteLots: 200000 }, "invalid"],
    [{ ...terms, availableQuoteLots: -1n }, "unsupported"],
    [{ ...terms, feeBps: undefined }, "invalid"],
    [{ ...terms, feeBps: 0.5 }, "invalid"],
    [{ ...terms, feeBps: 10_001 }, "unsupported"],
    [{ ...terms, fixedCostQuoteLots: -1n }, "unsupported"],
    [{ ...terms, feeBps: 25, quotedFeeQuoteLots: 1n }, "unsupported"],
    [{ ...terms, reserve: undefined }, "invalid"],
    [{ ...terms, reserve: { value: 1n, decimals: 19 } }, "unsupported"],
    [{ ...terms, asset: "SOL" }, "unsupported"],
    [{ ...terms, quoteDecimals: 9 }, "unsupported"],
    [{ ...terms, source: "estimated" }, "unsupported"],
    [{ ...terms, source: "live-wallet" }, "unsupported"],
  ])(
    "rejects untrusted, missing, contradictory or unsupported funding at case %#",
    (caseTerms, status) => {
      expect(
        calculateUsdcTopUp({
          ...request(),
          terms: caseTerms as UsdcTopUpTerms,
        }),
      ).toMatchObject({ status });
    },
  );

  it("rejects invalid grids, unsupported actions, and overflow in credit, reserve, debit or scan", () => {
    for (const action of ["swap", "quote"]) {
      expect(
        calculateUsdcTopUp({ ...request(), action } as UsdcTopUpRequest),
      ).toMatchObject({ status: "unsupported" });
    }
    expect(
      calculateUsdcTopUp({ ...request(), targetCushionQuoteLots: -1n }),
    ).toMatchObject({ status: "unsupported" });
    expect(
      calculateUsdcTopUp({ ...request(), targetCushionQuoteLots: maxSigned }),
    ).toMatchObject({
      status: "unsupported",
      reason: expect.stringContaining("required credit"),
    });
    expect(
      calculateUsdcTopUp({
        ...request(),
        terms: { ...terms, fixedCostQuoteLots: maxSigned },
      }),
    ).toMatchObject({
      status: "unsupported",
      reason: expect.stringContaining("total debit"),
    });
    expect(
      calculateUsdcTopUp({
        ...request(),
        terms: { ...terms, reserve: { value: maxSigned, decimals: 0 } },
      }),
    ).toMatchObject({
      status: "unsupported",
      reason: expect.stringContaining("reserve quote lots"),
    });
    expect(
      calculateUsdcTopUp({
        ...request(),
        source: {
          kind: "controlled",
          inputs: inputs(),
          path: { ...path, endBps: -801 },
        },
      }),
    ).toMatchObject({ status: "invalid" });
    expect(
      calculateUsdcTopUp({
        ...request(),
        source: {
          kind: "controlled",
          inputs: inputs(),
          path: {
            kind: "combined-ticks",
            points: [
              { btcMarkTicks: 51_575n, solIndexTicks: 6_336n },
              { btcMarkTicks: maxSigned, solIndexTicks: 6_740n },
            ],
          },
        },
      }),
    ).toMatchObject({
      status: "unsupported",
      pointIndex: 2,
      reason: expect.stringContaining("quote-lot range"),
    });
    expect(
      calculateUsdcTopUp({
        ...request(),
        targetCushionQuoteLots: maxSigned - 100_000n,
        terms: {
          ...terms,
          availableQuoteLots: maxSigned,
          capQuoteLots: maxSigned,
          fixedCostQuoteLots: 0n,
          feeBps: 0,
          reserve: { value: 0n, decimals: 6 },
        },
      }),
    ).toMatchObject({
      status: "unsupported",
      pointIndex: 0,
      reason: expect.stringContaining("quote-lot range"),
    });
  });

  it("derives and replays exact minima for both legs of the same checked Collateral Twin report", () => {
    const seed = inputs();
    const original = structuredClone(seed);
    const twin = runCollateralTwin({ kind: "controlled", inputs: seed }, path);
    if ("reason" in twin) throw new Error(twin.reason);

    const reference = report({
      ...request(),
      source: {
        kind: "collateral-twin",
        reportJson: twin.json,
        leg: "reference",
      },
    });
    const quoteOnly = report({
      ...request(),
      source: { kind: "collateral-twin", reportJson: twin.json, leg: "twin" },
    });

    expect(reference.report).toMatchObject({
      provenance: {
        kind: "collateral-twin-replay",
        leg: "reference",
        evidence: "controlled",
      },
      summary: {
        minimumTopUpQuoteLots: "92320",
        worstBefore: { index: 8, shockBps: -800, cushionQuoteLots: "-32320" },
        worstAfter: { index: 8, cushionQuoteLots: "60000" },
      },
    });
    expect(quoteOnly.report).toMatchObject({
      provenance: {
        kind: "collateral-twin-replay",
        leg: "twin",
        evidence: "hypothetical",
      },
      summary: {
        minimumTopUpQuoteLots: "6080",
        worstBefore: { index: 0, cushionQuoteLots: "53920" },
        worstAfter: { index: 0, cushionQuoteLots: "60000" },
        costsAtRequiredCredit: {
          debitQuoteLots: "6596",
          variableFeeQuoteLots: "16",
        },
      },
    });
    for (const result of [reference, quoteOnly]) {
      expect(result).toMatchObject({
        status: "feasible",
        report: {
          assumptions: {
            hypothetical: true,
            exactParity: false,
            balanceAndFees: "controlled",
          },
          inputs: {
            baseLots: "-33",
            virtualQuoteLots: "169658323",
            markTicks: "51575",
            unsettledFundingQuoteLots: "-31",
          },
          summary: { oneLotLess: { worst: { cushionQuoteLots: "59999" } } },
        },
      });
      expect(replayUsdcTopUp(result.json)).toEqual({
        ...result,
        origin: "replayed",
      });
    }
    expect(reference.report.grid).toEqual(quoteOnly.report.grid);
    expect(seed).toEqual(original);
    expect(
      calculateUsdcTopUp({
        ...request(),
        source: {
          kind: "collateral-twin",
          reportJson: twin.json + "\n",
          leg: "reference",
        },
      }),
    ).toMatchObject({ status: "invalid" });
  });

  it("exports canonical reports and rejects tampered provenance, grids, terms and results", () => {
    const result = report();
    expect(report().json).toBe(result.json);
    expect(replayUsdcTopUp(result.json)).toEqual({
      ...result,
      origin: "replayed",
    });
    const variants = [
      "",
      result.json + "\n",
      result.json.replace('"feeBps":25', '"feeBps":24'),
      result.json.replace(
        '"availableQuoteLots":"200000"',
        '"availableQuoteLots":200000',
      ),
      result.json.replace(
        '"minimumTopUpQuoteLots":"92320"',
        '"minimumTopUpQuoteLots":"92319"',
      ),
      result.json.replace('"kind":"controlled"', '"kind":"live"'),
      JSON.stringify({
        ...result.report,
        grid: result.report.grid.slice().reverse(),
      }),
      JSON.stringify({
        ...result.report,
        inputs: { ...result.report.inputs, orders: [] },
      }),
    ];
    for (const modified of variants) {
      expect(["invalid", "unsupported"]).toContain(
        replayUsdcTopUp(modified).status,
      );
    }
  });
});
