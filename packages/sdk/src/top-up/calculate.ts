import { encodeEvidence, type DecimalStrings } from "../stress/evidence.js";
import { knownFields, record, unsupported } from "../stress/input.js";
import {
  scanStressGrid,
  stressFailure,
  type StressPoint,
} from "../stress/reverse.js";
import { topUpScenario, type UsdcTopUpSource } from "./source.js";
import {
  exactAmount,
  reserveQuoteLots,
  topUpCosts,
  topUpTerms,
  type UsdcTopUpTerms,
} from "./terms.js";

export interface UsdcTopUpRequest {
  readonly action: "usdc-top-up";
  readonly source: UsdcTopUpSource;
  readonly targetCushionQuoteLots: bigint;
  readonly terms: UsdcTopUpTerms;
}

const format = "marginbreak.usdc-top-up";
const version = 1;
const model = "phoenix-position-margin-ticks-v1";

function worstPoint(point: StressPoint) {
  return {
    index: point.index,
    btcMarkTicks: point.btcMarkTicks,
    solIndexTicks: point.solIndexTicks,
    shockBps: point.shockBps,
    cushionQuoteLots: point.margin.maintenanceBufferQuoteLots,
    effectiveCollateralQuoteLots: point.margin.effectiveCollateralQuoteLots,
    maintenanceMarginQuoteLots: point.margin.maintenanceMarginQuoteLots,
  };
}

type SupportedStatus = "already-passes" | "feasible" | "infeasible";
type WorstPoint = ReturnType<typeof worstPoint>;
type Costs = ReturnType<typeof topUpCosts>;

interface TopUpSummary {
  readonly status: SupportedStatus;
  readonly requiredCreditQuoteLots: bigint;
  readonly minimumTopUpQuoteLots: bigint | null;
  readonly postTopUpUsdcQuoteLots: bigint | null;
  readonly reserveQuoteLots: bigint;
  readonly walletRemainingAtRequiredCreditQuoteLots: bigint;
  readonly costsAtRequiredCredit: Costs;
  readonly limits: readonly ("cap" | "available-after-reserve")[];
  readonly worstBefore: WorstPoint;
  readonly worstAfter: WorstPoint | null;
  readonly oneLotLess: {
    readonly creditQuoteLots: bigint;
    readonly worst: WorstPoint;
  } | null;
}

function reportData(
  scenario: ReturnType<typeof topUpScenario>,
  terms: UsdcTopUpTerms,
  target: bigint,
  summary: TopUpSummary,
) {
  return {
    format,
    version,
    model,
    provenance: scenario.provenance,
    assumptions: {
      hypothetical: true,
      exactParity: false,
      balanceAndFees: "controlled",
      goal: "all-cushions-at-least-target",
      creditUnit: "USDC-quote-lot",
      feeFunding: "outside-trader-collateral",
      feeAndReserveRounding: "ceil",
    } as const,
    inputs: scenario.inputs,
    terms,
    targetCushionQuoteLots: target,
    path: scenario.grid.path,
    grid: scenario.grid.prices.map(
      ({ shockBps, btcMarkTicks, solIndexTicks }) =>
        [shockBps, btcMarkTicks, solIndexTicks] as const,
    ),
    summary,
  };
}

export type UsdcTopUpReport = DecimalStrings<ReturnType<typeof reportData>>;

export type UsdcTopUpResult =
  | {
      readonly status: SupportedStatus;
      readonly origin: "generated" | "replayed";
      readonly report: UsdcTopUpReport;
      readonly json: string;
    }
  | {
      readonly status: "invalid" | "unsupported";
      readonly reason: string;
      readonly pointIndex: number | null;
    };

function resultFor(
  scenario: ReturnType<typeof topUpScenario>,
  terms: UsdcTopUpTerms,
  target: bigint,
  summary: TopUpSummary,
): UsdcTopUpResult {
  return {
    status: summary.status,
    origin: "generated",
    ...encodeEvidence(reportData(scenario, terms, target, summary)),
  };
}

export function isTopUpV1(row: Record<string, unknown>): boolean {
  return (
    row.format === format && row.version === version && row.model === model
  );
}

/** Computes and verifies the minimum hypothetical integer credit across the complete scenario grid. */
export function calculateUsdcTopUp(request: UsdcTopUpRequest): UsdcTopUpResult {
  try {
    const row = record(request, "top-up request");
    knownFields(
      row,
      ["action", "source", "targetCushionQuoteLots", "terms"],
      "top-up request",
    );
    if (row.action !== "usdc-top-up")
      unsupported("only hypothetical USDC top-ups are supported");
    const terms = topUpTerms(row.terms);
    const target = exactAmount(row.targetCushionQuoteLots, "target cushion");
    const reserve = reserveQuoteLots(terms.reserve);
    const scenario = topUpScenario(row.source);

    const scan = (credit: bigint) =>
      scanStressGrid(
        {
          ...scenario.inputs,
          usdcQuoteLots: scenario.inputs.usdcQuoteLots + credit,
        },
        scenario.grid,
        scenario.stressProvenance,
      );
    const before = scan(0n);
    if ("reason" in before) return before;
    const worstBefore = worstPoint(before.worst);
    const deficit = target - worstBefore.cushionQuoteLots;
    const required = exactAmount(
      deficit > 0n ? deficit : 0n,
      "required credit",
    );
    const costs = topUpCosts(required, terms);
    const remaining = terms.availableQuoteLots - costs.debitQuoteLots;
    const limits: TopUpSummary["limits"][number][] = [];
    if (required > terms.capQuoteLots) limits.push("cap");
    if (remaining < reserve) limits.push("available-after-reserve");

    const summary = {
      requiredCreditQuoteLots: required,
      reserveQuoteLots: reserve,
      walletRemainingAtRequiredCreditQuoteLots: remaining,
      costsAtRequiredCredit: costs,
      limits,
      worstBefore,
    };
    if (limits.length > 0)
      return resultFor(scenario, terms, target, {
        ...summary,
        status: "infeasible",
        minimumTopUpQuoteLots: null,
        postTopUpUsdcQuoteLots: null,
        worstAfter: null,
        oneLotLess: null,
      });
    if (required === 0n)
      return resultFor(scenario, terms, target, {
        ...summary,
        status: "already-passes",
        minimumTopUpQuoteLots: 0n,
        postTopUpUsdcQuoteLots: scenario.inputs.usdcQuoteLots,
        worstAfter: worstBefore,
        oneLotLess: null,
      });

    // A USDC credit shifts every supported cushion by the same integer amount.
    // Prove both adjacent outcomes through the shared engine.
    const after = scan(required);
    if ("reason" in after) return after;
    const oneLess = scan(required - 1n);
    if ("reason" in oneLess) return oneLess;
    const worstAfter = worstPoint(after.worst);
    const worstOneLess = worstPoint(oneLess.worst);
    if (
      worstAfter.index !== worstBefore.index ||
      worstOneLess.index !== worstBefore.index ||
      worstAfter.cushionQuoteLots !== target ||
      worstOneLess.cushionQuoteLots !== target - 1n
    )
      unsupported("shared valuation could not verify the exact minimum");

    return resultFor(scenario, terms, target, {
      ...summary,
      status: "feasible",
      minimumTopUpQuoteLots: required,
      postTopUpUsdcQuoteLots: scenario.inputs.usdcQuoteLots + required,
      worstAfter,
      oneLotLess: { creditQuoteLots: required - 1n, worst: worstOneLess },
    });
  } catch (error) {
    return stressFailure(error, null);
  }
}
