import {
  calculateUsdcTopUp,
  reverseStress,
  type ControlledStressInputs,
} from "@marginbreak/sdk";
import { priceCandles, type densities } from "./candle-path.js";
import { quote } from "./format.js";

export const btcPaths = {
  selloff: [0, -25, 85, 35, 125, 100],
  recovery: [0, 85, 115, 45, -55, 100],
  sideways: [0, -22, 30, -28, 27, 100],
} as const;

export function btcCandleResult(
  inputs: ControlledStressInputs,
  terms: { budget: bigint; target: bigint },
  turns: readonly number[],
  count: (typeof densities)[number],
  textured: boolean,
) {
  const source = { kind: "controlled", inputs } as const;
  const origin = inputs.markTicks;
  const pathTo = (ticks: bigint) =>
    ({
      kind: "tick-grid",
      axis: "btc-mark",
      endTicks: ticks,
      stepTicks: ticks > origin ? ticks - origin : origin - ticks,
    }) as const;
  const baseline = reverseStress(source, pathTo(origin - 1n));
  if ("reason" in baseline) throw new Error(baseline.reason);
  const start = baseline.baseline.margin.maintenanceBufferQuoteLots;
  const observed = new Map([[origin, start]]);
  const candles = priceCandles(origin, turns, count, textured).map((candle) => {
    let cushion = observed.get(candle.close);
    if (cushion === undefined) {
      const point = reverseStress(source, pathTo(candle.close));
      if ("reason" in point) throw new Error(point.reason);
      cushion = point.end.margin.maintenanceBufferQuoteLots;
      observed.set(candle.close, cushion);
    }
    return { ...candle, cushion };
  });

  // Every pair includes the baseline. The maximum of the SDK-proven
  // per-pair credits is the exact minimum across the union of closes.
  let credit = 0n;
  let creditResult: string | undefined;
  for (const close of observed.keys()) {
    if (close === origin && observed.size > 1) continue;
    if (
      close === origin &&
      baseline.end.margin.maintenanceBufferQuoteLots < start
    ) {
      creditResult = "Unavailable for a flat path";
      break;
    }
    const topUp = calculateUsdcTopUp({
      action: "usdc-top-up",
      source: {
        ...source,
        path: pathTo(close === origin ? origin - 1n : close),
      },
      targetCushionQuoteLots: terms.target,
      terms: {
        source: "controlled",
        asset: "USDC",
        quoteDecimals: 6,
        availableQuoteLots: terms.budget,
        capQuoteLots: terms.budget,
        fixedCostQuoteLots: 0n,
        feeBps: 0,
        reserve: { value: 0n, decimals: 6 },
      },
    });
    if ("reason" in topUp) {
      creditResult = "Unavailable for this simulated path";
      break;
    }
    const amount = topUp.report.summary.minimumTopUpQuoteLots;
    if (amount === null) {
      creditResult = "Infeasible under assumed budget";
      break;
    }
    if (BigInt(amount) > credit) credit = BigInt(amount);
  }
  return {
    candles,
    detail: `Hypothetical credit across all closes: ${creditResult ?? quote(credit) + " USDC"} · Target ${quote(terms.target)} USDC · Budget ${quote(terms.budget)} USDC · Zero fees and reserve`,
  };
}
