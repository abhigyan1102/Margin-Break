import {
  integer,
  invalid,
  knownFields,
  positiveTicks,
  record,
  unsupported,
  type ControlledStressInputs,
} from "./input.js";

export const maxStressPoints = 1_024;

export type StressAxis = "btc-mark" | "sol-index";

export type StressPath =
  | {
      readonly kind: "bps-grid";
      readonly axis: StressAxis;
      readonly endBps: number;
      readonly stepBps: number;
    }
  | {
      readonly kind: "tick-grid";
      readonly axis: StressAxis;
      readonly endTicks: bigint;
      readonly stepTicks: bigint;
    }
  | {
      readonly kind: "combined-ticks";
      readonly points: readonly {
        readonly btcMarkTicks: bigint;
        readonly solIndexTicks: bigint;
      }[];
    };

export interface ScenarioPrices {
  readonly btcMarkTicks: bigint;
  readonly solIndexTicks: bigint | null;
  readonly shockBps: number | null;
}

function checkCount(steps: bigint) {
  if (steps >= BigInt(maxStressPoints)) {
    invalid(`path exceeds ${maxStressPoints} points including baseline`);
  }
  return Number(steps) + 1;
}

function axisOrigin(
  axis: unknown,
  base: ScenarioPrices,
): { axis: StressAxis; origin: bigint } {
  if (axis === "btc-mark") return { axis, origin: base.btcMarkTicks };
  if (axis !== "sol-index")
    invalid("expected btc-mark or sol-index shock axis");
  if (base.solIndexTicks === null)
    unsupported("SOL-index shock requires controlled native SOL collateral");
  return { axis, origin: base.solIndexTicks };
}

function onAxis(
  base: ScenarioPrices,
  axis: StressAxis,
  ticks: bigint,
  shockBps: number | null,
): ScenarioPrices {
  return axis === "btc-mark"
    ? { ...base, btcMarkTicks: ticks, shockBps }
    : { ...base, solIndexTicks: ticks, shockBps };
}

export interface ScenarioGrid {
  readonly prices: readonly ScenarioPrices[];
  readonly shockedPrices: readonly StressAxis[];
}

export function buildGrid(
  inputs: ControlledStressInputs,
  value: unknown,
): ScenarioGrid & { readonly path: StressPath } {
  const path = record(value, "stress path");
  const base: ScenarioPrices = {
    btcMarkTicks: inputs.markTicks,
    solIndexTicks: inputs.sol?.indexTicks ?? null,
    shockBps: null,
  };

  if (path.kind === "bps-grid") {
    knownFields(path, ["kind", "axis", "endBps", "stepBps"], "BPS path");
    const { axis, origin } = axisOrigin(path.axis, base);
    const end = integer(path.endBps, "endBps");
    const step = integer(path.stepBps, "stepBps");
    if (
      end < -9_999 ||
      end === 0 ||
      end > 10_000 ||
      step <= 0 ||
      end % step !== 0
    ) {
      invalid(
        "nonzero BPS endpoint in [-9999, 10000] must be divisible by a positive step",
      );
    }
    const stride = end < 0 ? -step : step;
    const count = checkCount(BigInt(end / stride));
    return {
      path: { kind: "bps-grid", axis, endBps: end, stepBps: step },
      shockedPrices: [axis],
      prices: Array.from({ length: count }, (_, index) => {
        const shock = index === 0 ? 0 : stride * index;
        // Half-up for a positive absolute price, including shocks below zero BPS.
        const ticks = (origin * (10_000n + BigInt(shock)) + 5_000n) / 10_000n;
        return onAxis(base, axis, ticks, shock);
      }),
    };
  }

  if (path.kind === "tick-grid") {
    knownFields(path, ["kind", "axis", "endTicks", "stepTicks"], "tick path");
    const { axis, origin } = axisOrigin(path.axis, base);
    const end = positiveTicks(path.endTicks, "endTicks");
    const step = positiveTicks(path.stepTicks, "stepTicks");
    const delta = end - origin;
    if (delta === 0n || delta % step !== 0n) {
      invalid(
        "tick endpoint must differ from baseline by an exact multiple of the step",
      );
    }
    const stride = delta < 0n ? -step : step;
    const count = checkCount(delta / stride);
    return {
      path: { kind: "tick-grid", axis, endTicks: end, stepTicks: step },
      shockedPrices: [axis],
      prices: Array.from({ length: count }, (_, index) =>
        onAxis(base, axis, origin + BigInt(index) * stride, null),
      ),
    };
  }

  if (path.kind === "combined-ticks") {
    knownFields(path, ["kind", "points"], "combined path");
    if (base.solIndexTicks === null)
      unsupported("combined path requires controlled native SOL collateral");
    const points: unknown = path.points;
    if (!Array.isArray(points) || points.length === 0)
      invalid("combined path must supply at least one point after baseline");
    checkCount(BigInt(points.length));
    const pairs: { btcMarkTicks: bigint; solIndexTicks: bigint }[] = [];
    for (const value of points as unknown[]) {
      const point = record(value, "combined tick point");
      knownFields(
        point,
        ["btcMarkTicks", "solIndexTicks"],
        "combined tick point",
      );
      pairs.push({
        btcMarkTicks: positiveTicks(point.btcMarkTicks, "btcMarkTicks"),
        solIndexTicks: positiveTicks(point.solIndexTicks, "solIndexTicks"),
      });
    }
    return {
      path: { kind: "combined-ticks", points: pairs },
      prices: [base, ...pairs.map((prices) => ({ ...prices, shockBps: null }))],
      shockedPrices: ["btc-mark", "sol-index"],
    };
  }

  invalid("unknown stress path");
}
