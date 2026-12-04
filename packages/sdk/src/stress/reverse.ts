import { computeMarginAtTicks } from "../phoenix/margin-math.js";
import { PhoenixReadError } from "../phoenix/wire.js";
import {
  buildGrid,
  type ScenarioGrid,
  type ScenarioPrices,
  type StressAxis,
  type StressPath,
} from "./grid.js";
import {
  maxPriceTicks,
  resolveSource,
  StressInputError,
  unsupported,
  type ControlledStressInputs,
  type StressProvenance,
  type StressSource,
} from "./input.js";

type Margin = ReturnType<typeof computeMarginAtTicks>;

export interface StressAttribution {
  readonly usdcBalanceQuoteLots: bigint;
  readonly discountedSolQuoteLots: bigint;
  readonly discountedBtcPnlQuoteLots: bigint;
  readonly unsettledFundingQuoteLots: bigint;
  /** Signed contribution to the buffer, equal to minus the maintenance requirement. */
  readonly maintenanceQuoteLots: bigint;
}

export interface StressPoint extends ScenarioPrices {
  readonly index: number;
  readonly margin: Margin;
  readonly attribution: StressAttribution;
  readonly changeFromBaseline: StressAttribution & {
    readonly bufferQuoteLots: bigint;
  };
}

export interface StressRange {
  readonly pointCount: number;
  readonly btcMarkTicks: { readonly min: bigint; readonly max: bigint };
  readonly solIndexTicks: { readonly min: bigint; readonly max: bigint } | null;
}

interface CompletedStress {
  readonly provenance: StressProvenance;
  readonly assumptions: {
    readonly hypothetical: true;
    readonly exactParity: false;
    readonly quoteDecimals: 6;
    readonly inputsAtBaseline: ControlledStressInputs;
    readonly shockedPrices: readonly StressAxis[];
  };
  readonly range: StressRange;
  readonly baseline: StressPoint;
  readonly end: StressPoint;
  readonly worst: StressPoint;
}

export type ReverseStressResult =
  | (CompletedStress & {
      readonly status: "first-breach";
      readonly firstBreach: StressPoint;
      readonly previous: StressPoint;
    })
  | (CompletedStress & {
      readonly status: "already-below";
      readonly firstBreach: StressPoint;
      readonly previous: null;
    })
  | (CompletedStress & {
      readonly status: "no-crossing";
      readonly firstBreach: null;
      readonly previous: null;
    })
  | {
      readonly status: "invalid" | "unsupported";
      readonly reason: string;
      readonly pointIndex: number | null;
    };

function evaluate(inputs: ControlledStressInputs, prices: ScenarioPrices) {
  for (const ticks of [prices.btcMarkTicks, prices.solIndexTicks]) {
    if (ticks !== null && (ticks <= 0n || ticks > maxPriceTicks))
      unsupported("scenario falls outside the positive signed tick range");
  }
  const sol =
    inputs.sol === null
      ? null
      : {
          ...inputs.sol,
          indexTicks: prices.solIndexTicks ?? inputs.sol.indexTicks,
        };
  const margin = computeMarginAtTicks({
    ...inputs,
    markTicks: prices.btcMarkTicks,
    sol,
  });
  const attribution: StressAttribution = {
    usdcBalanceQuoteLots: inputs.usdcQuoteLots,
    discountedSolQuoteLots: margin.discountedSolQuoteLots,
    discountedBtcPnlQuoteLots: margin.discountedUnrealizedPnlQuoteLots,
    unsettledFundingQuoteLots: margin.unsettledFundingQuoteLots,
    maintenanceQuoteLots: -margin.maintenanceMarginQuoteLots,
  };
  return { margin, attribution };
}

function priceRange(prices: readonly ScenarioPrices[]): StressRange {
  const [first] = prices;
  if (!first) throw new Error("stress grid is empty");
  let btcMin = first.btcMarkTicks;
  let btcMax = first.btcMarkTicks;
  let solMin = first.solIndexTicks;
  let solMax = first.solIndexTicks;
  for (const price of prices) {
    if (price.btcMarkTicks < btcMin) btcMin = price.btcMarkTicks;
    if (price.btcMarkTicks > btcMax) btcMax = price.btcMarkTicks;
    if (
      solMin !== null &&
      price.solIndexTicks !== null &&
      price.solIndexTicks < solMin
    )
      solMin = price.solIndexTicks;
    if (
      solMax !== null &&
      price.solIndexTicks !== null &&
      price.solIndexTicks > solMax
    )
      solMax = price.solIndexTicks;
  }
  return {
    pointCount: prices.length,
    btcMarkTicks: { min: btcMin, max: btcMax },
    solIndexTicks:
      solMin === null || solMax === null ? null : { min: solMin, max: solMax },
  };
}

export function stressFailure(error: unknown, pointIndex: number | null) {
  if (error instanceof StressInputError)
    return { status: error.status, reason: error.message, pointIndex };
  if (
    error instanceof PhoenixReadError &&
    error.code === "unsupported-margin"
  ) {
    return {
      status: "unsupported" as const,
      reason: error.message,
      pointIndex,
    };
  }
  throw error;
}

export function scanStressGrid(
  inputs: ControlledStressInputs,
  { prices: grid, shockedPrices }: ScenarioGrid,
  provenance: StressProvenance,
): ReverseStressResult {
  let pointIndex: number | null = null;
  try {
    const [basePrices] = grid;
    if (!basePrices) throw new Error("stress grid is empty");
    pointIndex = 0;
    const base = evaluate(inputs, basePrices);

    function point(
      prices: ScenarioPrices,
      index: number,
      current: ReturnType<typeof evaluate>,
    ): StressPoint {
      const { margin, attribution } = current;
      return {
        ...prices,
        ...current,
        index,
        changeFromBaseline: {
          usdcBalanceQuoteLots:
            attribution.usdcBalanceQuoteLots -
            base.attribution.usdcBalanceQuoteLots,
          discountedSolQuoteLots:
            attribution.discountedSolQuoteLots -
            base.attribution.discountedSolQuoteLots,
          discountedBtcPnlQuoteLots:
            attribution.discountedBtcPnlQuoteLots -
            base.attribution.discountedBtcPnlQuoteLots,
          unsettledFundingQuoteLots:
            attribution.unsettledFundingQuoteLots -
            base.attribution.unsettledFundingQuoteLots,
          maintenanceQuoteLots:
            attribution.maintenanceQuoteLots -
            base.attribution.maintenanceQuoteLots,
          bufferQuoteLots:
            margin.maintenanceBufferQuoteLots -
            base.margin.maintenanceBufferQuoteLots,
        },
      };
    }

    const baseline = point(basePrices, 0, base);
    let end = baseline;
    let worst = baseline;
    let firstBreach: StressPoint | null = baseline.margin.belowMaintenance
      ? baseline
      : null;
    let previous: StressPoint | null = null;
    for (const [offset, prices] of grid.slice(1).entries()) {
      pointIndex = offset + 1;
      const current = point(prices, pointIndex, evaluate(inputs, prices));
      if (firstBreach === null && current.margin.belowMaintenance) {
        firstBreach = current;
        previous = end;
      }
      if (
        current.margin.maintenanceBufferQuoteLots <
        worst.margin.maintenanceBufferQuoteLots
      )
        worst = current;
      end = current;
    }

    const completed: CompletedStress = {
      provenance,
      assumptions: {
        hypothetical: true,
        exactParity: false,
        quoteDecimals: 6,
        inputsAtBaseline: structuredClone(inputs),
        shockedPrices,
      },
      range: priceRange(grid),
      baseline,
      end,
      worst,
    };
    if (firstBreach === null)
      return {
        ...completed,
        status: "no-crossing",
        firstBreach: null,
        previous: null,
      };
    if (previous === null)
      return {
        ...completed,
        status: "already-below",
        firstBreach,
        previous: null,
      };
    return { ...completed, status: "first-breach", firstBreach, previous };
  } catch (error) {
    return stressFailure(error, pointIndex);
  }
}

/** Evaluates the complete ordered price grid using the position-only Phoenix margin model. */
export function reverseStress(
  source: StressSource,
  path: StressPath,
): ReverseStressResult {
  try {
    const { inputs, provenance } = resolveSource(source);
    return scanStressGrid(inputs, buildGrid(inputs, path), provenance);
  } catch (error) {
    return stressFailure(error, null);
  }
}
