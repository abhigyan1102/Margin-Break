import { maxStressPoints, type StressPath } from "./grid.js";
import { controlledInputs, invalid, record } from "./input.js";

export type DecimalStrings<T> = T extends bigint
  ? `${bigint}`
  : T extends object
    ? { readonly [K in keyof T]: DecimalStrings<T[K]> }
    : T;

export function encodeEvidence<T>(value: T): {
  report: DecimalStrings<T>;
  json: string;
} {
  const json = JSON.stringify(value, (_key, value: unknown) =>
    typeof value === "bigint" ? value.toString() : value,
  );
  return { report: JSON.parse(json) as DecimalStrings<T>, json };
}

export function decimal(value: unknown, field: string): bigint {
  if (typeof value !== "string" || !/^(0|-?[1-9][0-9]{0,19})$/.test(value)) {
    invalid(`${field} must be a canonical decimal integer string`);
  }
  return BigInt(value);
}

export function decodeStressInputs(value: unknown) {
  const row = record(value, "report inputs");
  const btc = record(row.btc, "report BTC market rules");
  const tiers: unknown = btc.leverageTiers;
  if (!Array.isArray(tiers) || tiers.length > 16)
    invalid("malformed report leverage tiers");
  const spot =
    row.sol === null ? null : record(row.sol, "report SOL collateral");

  return controlledInputs({
    ...row,
    usdcQuoteLots: decimal(row.usdcQuoteLots, "usdcQuoteLots"),
    baseLots: decimal(row.baseLots, "baseLots"),
    virtualQuoteLots: decimal(row.virtualQuoteLots, "virtualQuoteLots"),
    unsettledFundingQuoteLots: decimal(
      row.unsettledFundingQuoteLots,
      "unsettledFundingQuoteLots",
    ),
    markTicks: decimal(row.markTicks, "markTicks"),
    btc: {
      ...btc,
      tickSize: decimal(btc.tickSize, "BTC tickSize"),
      leverageTiers: (tiers as unknown[]).map((entry) => {
        const tier = record(entry, "report leverage tier");
        const leverage = record(tier.maxLeverage, "report maxLeverage");
        return {
          ...tier,
          maxSizeBaseLots: decimal(tier.maxSizeBaseLots, "maxSizeBaseLots"),
          maxLeverage: {
            ...leverage,
            value: decimal(leverage.value, "maxLeverage.value"),
          },
        };
      }),
    },
    sol:
      spot === null
        ? null
        : {
            ...spot,
            indexTicks: decimal(spot.indexTicks, "SOL indexTicks"),
            nativeBalance: decimal(spot.nativeBalance, "SOL nativeBalance"),
            tickSize: decimal(spot.tickSize, "SOL tickSize"),
            maxGlobalBalance: decimal(
              spot.maxGlobalBalance,
              "SOL maxGlobalBalance",
            ),
          },
  });
}

export function decodeStressPath(value: unknown): StressPath {
  const path = record(value, "report path");
  if (path.kind === "tick-grid") {
    return {
      ...path,
      endTicks: decimal(path.endTicks, "endTicks"),
      stepTicks: decimal(path.stepTicks, "stepTicks"),
    } as StressPath;
  }
  if (path.kind === "combined-ticks") {
    const points = path.points;
    if (!Array.isArray(points) || points.length >= maxStressPoints)
      invalid("malformed combined report path");
    return {
      ...path,
      kind: "combined-ticks" as const,
      points: (points as unknown[]).map((entry) => {
        const point = record(entry, "report tick point");
        return {
          ...point,
          btcMarkTicks: decimal(point.btcMarkTicks, "btcMarkTicks"),
          solIndexTicks: decimal(point.solIndexTicks, "solIndexTicks"),
        };
      }),
    } as StressPath;
  }
  // buildGrid validates the path discriminator, shape and small scalars.
  return path as StressPath;
}
