import { buildGrid, type StressPath } from "../stress/grid.js";
import {
  bigint,
  controlledInputs,
  integer,
  knownFields,
  record,
  unsupported,
  type StressSource,
} from "../stress/input.js";
import {
  scanStressGrid,
  stressFailure,
  type StressPoint,
} from "../stress/reverse.js";

export type CollateralTwinSource = Extract<
  StressSource,
  { kind: "controlled" }
>;
export type CollateralTwinPath = Exclude<
  StressPath,
  { kind: "combined-ticks" }
> & {
  readonly axis: "sol-index";
};

const format = "marginbreak.collateral-twin";
const version = 1 as const;
const model = "phoenix-position-margin-ticks-v1";

function solDownPath(value: unknown, seedTicks: bigint): CollateralTwinPath {
  const row = record(value, "Collateral Twin path");
  if (row.axis !== "sol-index")
    unsupported("Collateral Twin shocks only the SOL collateral index");
  if (row.kind === "bps-grid") {
    knownFields(
      row,
      ["kind", "axis", "endBps", "stepBps"],
      "Collateral Twin BPS path",
    );
    const endBps = integer(row.endBps, "endBps");
    if (endBps >= 0)
      unsupported("Collateral Twin requires a downside SOL path");
    return {
      kind: "bps-grid",
      axis: "sol-index",
      endBps,
      stepBps: integer(row.stepBps, "stepBps"),
    };
  }
  if (row.kind === "tick-grid") {
    knownFields(
      row,
      ["kind", "axis", "endTicks", "stepTicks"],
      "Collateral Twin tick path",
    );
    const endTicks = bigint(row.endTicks, "endTicks");
    if (endTicks >= seedTicks)
      unsupported("Collateral Twin requires a downside SOL path");
    return {
      kind: "tick-grid",
      axis: "sol-index",
      endTicks,
      stepTicks: bigint(row.stepTicks, "stepTicks"),
    };
  }
  unsupported("Collateral Twin requires a bounded single-axis grid");
}

function marginValues(point: StressPoint) {
  return {
    effectiveCollateralQuoteLots: point.margin.effectiveCollateralQuoteLots,
    maintenanceMarginQuoteLots: point.margin.maintenanceMarginQuoteLots,
    cushionQuoteLots: point.margin.maintenanceBufferQuoteLots,
  };
}

function sameMargin(a: StressPoint, b: StressPoint) {
  const left = marginValues(a);
  const right = marginValues(b);
  return (
    left.effectiveCollateralQuoteLots === right.effectiveCollateralQuoteLots &&
    left.maintenanceMarginQuoteLots === right.maintenanceMarginQuoteLots &&
    left.cushionQuoteLots === right.cushionQuoteLots
  );
}

function boundary(point: StressPoint | null) {
  return point === null
    ? null
    : {
        index: point.index,
        solIndexTicks: point.solIndexTicks,
        shockBps: point.shockBps,
        discountedSolQuoteLots: point.margin.discountedSolQuoteLots,
        ...marginValues(point),
      };
}

interface TwinFailure {
  readonly status: "invalid" | "unsupported";
  readonly reason: string;
  readonly pointIndex: number | null;
}

type DecimalStrings<T> = T extends bigint
  ? `${bigint}`
  : T extends object
    ? { readonly [K in keyof T]: DecimalStrings<T[K]> }
    : T;

function makeReport(
  inputs: CollateralTwinSource["inputs"],
  path: CollateralTwinPath,
  prices: ReturnType<typeof buildGrid>["prices"],
  reference: {
    baseline: StressPoint;
    end: StressPoint;
    firstBreach: StressPoint | null;
    previous: StressPoint | null;
  },
  twin: { baseline: StressPoint; end: StressPoint },
) {
  const status: "no-divergence" | "diverged" =
    reference.firstBreach === null ? "no-divergence" : "diverged";
  return {
    format,
    version,
    model,
    provenance: {
      reference: "controlled",
      twin: "hypothetical",
      exactParity: false,
      atomic: false,
    } as const,
    assumptions: {
      quoteDecimals: 6,
      entryBasis: "signed-virtual-quote-lots",
      shockedPrice: "sol-collateral-index",
      conversion: "baseline-discounted-sol-quote-lots",
      breach: "cushion-below-zero",
    } as const,
    inputs,
    path,
    grid: prices.map(
      ({ shockBps, solIndexTicks }) => [shockBps, solIndexTicks] as const,
    ),
    summary: {
      status,
      equalBaseline: marginValues(reference.baseline),
      sourceUsdcQuoteLots: inputs.usdcQuoteLots,
      addedUsdcQuoteLots: reference.baseline.margin.discountedSolQuoteLots,
      reference: {
        firstBreach: boundary(reference.firstBreach),
        previous: boundary(reference.previous),
        end: boundary(reference.end),
      },
      twin: {
        usdcQuoteLots: twin.baseline.attribution.usdcBalanceQuoteLots,
        constantAlongGrid: true as const,
        firstBreach: null,
        end: marginValues(twin.end),
      },
    },
  };
}

export type CollateralTwinReport = DecimalStrings<
  ReturnType<typeof makeReport>
>;

export type CollateralTwinResult =
  | {
      readonly status: "diverged" | "no-divergence";
      readonly origin: "generated" | "replayed";
      readonly report: CollateralTwinReport;
      readonly json: string;
    }
  | TwinFailure;

/** Compares a controlled SOL-only price path with the same position backed by equivalent modeled quote lots. */
export function runCollateralTwin(
  source: CollateralTwinSource,
  path: CollateralTwinPath,
): CollateralTwinResult {
  try {
    const row = record(source, "Collateral Twin source");
    if (row.kind !== "controlled")
      unsupported("Collateral Twin requires explicitly controlled inputs");
    knownFields(row, ["kind", "inputs"], "Collateral Twin source");
    const inputs = controlledInputs(row.inputs);
    if (inputs.sol === null)
      unsupported("Collateral Twin requires a positive controlled SOL balance");
    const normalizedPath = solDownPath(path, inputs.sol.indexTicks);
    const grid = buildGrid(inputs, normalizedPath);
    if (grid.prices.some((point) => point.btcMarkTicks !== inputs.markTicks))
      unsupported("SOL-only grid changed the BTC mark");
    const provenance = { kind: "controlled" } as const;
    const reference = scanStressGrid(inputs, grid, provenance);
    if ("reason" in reference) return reference;
    if (reference.status === "already-below")
      unsupported("reference starts below maintenance");

    const twinUsdc =
      inputs.usdcQuoteLots + reference.baseline.margin.discountedSolQuoteLots;
    const twin = scanStressGrid(
      { ...inputs, usdcQuoteLots: twinUsdc, sol: null },
      {
        shockedPrices: [],
        prices: grid.prices.map(({ btcMarkTicks, shockBps }) => ({
          btcMarkTicks,
          solIndexTicks: null,
          shockBps,
        })),
      },
      provenance,
    );
    if ("reason" in twin) return twin;
    if (!sameMargin(reference.baseline, twin.baseline))
      unsupported("baseline margins do not match exactly");
    if (twin.status !== "no-crossing" || !sameMargin(twin.baseline, twin.end))
      unsupported("USDC twin changed along the SOL-only path");

    const raw = makeReport(
      inputs,
      normalizedPath,
      grid.prices,
      reference,
      twin,
    );
    const json = JSON.stringify(raw, (_key, value: unknown) =>
      typeof value === "bigint" ? value.toString() : value,
    );
    return {
      status: raw.summary.status,
      origin: "generated",
      report: JSON.parse(json) as CollateralTwinReport,
      json,
    };
  } catch (error) {
    return stressFailure(error, null);
  }
}

export function isTwinV1(row: Record<string, unknown>): boolean {
  return (
    row.format === format && row.version === version && row.model === model
  );
}
