import { checkedStressContext } from "../phoenix/margin-baseline.js";
import type { MarginInputsAtTicks } from "../phoenix/margin-math.js";
import type { PhoenixBtcMarginBaseline } from "../phoenix/read.js";

export type ControlledStressInputs = MarginInputsAtTicks;

export type StressSource =
  | {
      readonly kind: "checked-baseline";
      readonly baseline: PhoenixBtcMarginBaseline;
    }
  | { readonly kind: "controlled"; readonly inputs: ControlledStressInputs };

export type StressProvenance =
  | { readonly kind: "controlled" }
  | {
      readonly kind: "checked-baseline";
      readonly transport: "default" | "caller-provided";
      readonly traderSlot: bigint;
      readonly traderSlotIndex: number;
    };

export class StressInputError extends Error {
  constructor(
    readonly status: "invalid" | "unsupported",
    detail: string,
  ) {
    super(detail);
  }
}

export function invalid(detail: string): never {
  throw new StressInputError("invalid", detail);
}

export function unsupported(detail: string): never {
  throw new StressInputError("unsupported", detail);
}

export const maxPriceTicks = (1n << 63n) - 1n;
const maxNativeUnits = (1n << 64n) - 1n;

export function record(value: unknown, name: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    invalid(`${name} must be an object`);
  return value as Record<string, unknown>;
}

export function knownFields(
  row: Record<string, unknown>,
  fields: readonly string[],
  name: string,
) {
  if (Object.keys(row).some((field) => !fields.includes(field))) {
    unsupported(`unrecognized fields in ${name}`);
  }
}

export function bigint(value: unknown, field: string): bigint {
  if (typeof value !== "bigint") invalid(`${field} must be a bigint`);
  return value;
}

export function integer(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value))
    invalid(`${field} must be a safe integer`);
  return value;
}

export function positiveTicks(value: unknown, field: string): bigint {
  const ticks = bigint(value, field);
  if (ticks <= 0n) invalid(`${field} must be positive`);
  if (ticks > maxPriceTicks)
    unsupported(`${field} exceeds the signed tick range`);
  return ticks;
}

function rawUnits(
  value: unknown,
  field: string,
  max: bigint,
  min = 1n,
): bigint {
  const units = bigint(value, field);
  if (units < min || units > max)
    unsupported(`${field} is outside the supported integer range`);
  return units;
}

function boundedInteger(value: unknown, field: string, max: number) {
  const amount = integer(value, field);
  if (amount < 0 || amount > max)
    unsupported(`${field} is outside the supported range`);
  return amount;
}

export function controlledInputs(value: unknown): ControlledStressInputs {
  const input = record(value, "controlled inputs");
  knownFields(
    input,
    [
      "usdcQuoteLots",
      "baseLots",
      "virtualQuoteLots",
      "unsettledFundingQuoteLots",
      "markTicks",
      "btc",
      "sol",
    ],
    "controlled inputs",
  );
  const btc = record(input.btc, "BTC market rules");
  knownFields(
    btc,
    [
      "tickSize",
      "baseLotsDecimals",
      "leverageTiers",
      "maintenanceBps",
      "positivePnlBps",
    ],
    "BTC market rules",
  );
  const tiers: unknown = btc.leverageTiers;
  if (!Array.isArray(tiers)) invalid("leverageTiers must be an array");
  if (tiers.length === 0 || tiers.length > 16)
    unsupported("expected 1 to 16 leverage tiers");
  const leverageTiers = Array.from({ length: tiers.length }, (_, index) => {
    if (!Object.hasOwn(tiers, index) || tiers[index] === undefined)
      invalid("leverageTiers contains a missing element");
    const tier = record(tiers[index], "leverage tier");
    knownFields(tier, ["maxSizeBaseLots", "maxLeverage"], "leverage tier");
    const leverage = record(tier.maxLeverage, "maxLeverage");
    knownFields(leverage, ["value", "decimals"], "maxLeverage");
    return {
      maxSizeBaseLots: rawUnits(
        tier.maxSizeBaseLots,
        "maxSizeBaseLots",
        maxNativeUnits,
      ),
      maxLeverage: {
        value: rawUnits(leverage.value, "maxLeverage.value", maxNativeUnits),
        decimals: boundedInteger(leverage.decimals, "maxLeverage.decimals", 30),
      },
    };
  });

  let sol: ControlledStressInputs["sol"] = null;
  if (input.sol !== null) {
    const spot = record(input.sol, "native SOL collateral");
    knownFields(
      spot,
      [
        "indexTicks",
        "nativeBalance",
        "tickSize",
        "baseLotsDecimals",
        "maxGlobalBalance",
        "minMarginDiscountBps",
        "maxMarginDiscountBps",
      ],
      "native SOL collateral",
    );
    sol = {
      indexTicks: positiveTicks(spot.indexTicks, "SOL indexTicks"),
      nativeBalance: rawUnits(
        spot.nativeBalance,
        "SOL nativeBalance",
        maxNativeUnits,
      ),
      tickSize: rawUnits(spot.tickSize, "SOL tickSize", maxPriceTicks),
      baseLotsDecimals: boundedInteger(
        spot.baseLotsDecimals,
        "SOL baseLotsDecimals",
        9,
      ),
      maxGlobalBalance: rawUnits(
        spot.maxGlobalBalance,
        "SOL maxGlobalBalance",
        maxNativeUnits,
      ),
      minMarginDiscountBps: boundedInteger(
        spot.minMarginDiscountBps,
        "minMarginDiscountBps",
        10_000,
      ),
      maxMarginDiscountBps: boundedInteger(
        spot.maxMarginDiscountBps,
        "maxMarginDiscountBps",
        10_000,
      ),
    };
  }

  return {
    usdcQuoteLots: rawUnits(
      input.usdcQuoteLots,
      "usdcQuoteLots",
      maxPriceTicks,
      -maxPriceTicks - 1n,
    ),
    baseLots: rawUnits(
      input.baseLots,
      "baseLots",
      maxPriceTicks,
      -maxPriceTicks - 1n,
    ),
    virtualQuoteLots: rawUnits(
      input.virtualQuoteLots,
      "virtualQuoteLots",
      maxPriceTicks,
      -maxPriceTicks - 1n,
    ),
    unsettledFundingQuoteLots: rawUnits(
      input.unsettledFundingQuoteLots,
      "unsettledFundingQuoteLots",
      maxPriceTicks,
      -maxPriceTicks - 1n,
    ),
    markTicks: positiveTicks(input.markTicks, "BTC markTicks"),
    btc: {
      tickSize: rawUnits(btc.tickSize, "BTC tickSize", maxPriceTicks),
      baseLotsDecimals: boundedInteger(
        btc.baseLotsDecimals,
        "BTC baseLotsDecimals",
        30,
      ),
      leverageTiers,
      maintenanceBps: boundedInteger(
        btc.maintenanceBps,
        "maintenanceBps",
        10_000,
      ),
      positivePnlBps: boundedInteger(
        btc.positivePnlBps,
        "positivePnlBps",
        10_000,
      ),
    },
    sol,
  };
}

export function resolveSource(value: unknown): {
  inputs: ControlledStressInputs;
  provenance: StressProvenance;
} {
  const source = record(value, "stress source");
  if (source.kind === "controlled") {
    knownFields(source, ["kind", "inputs"], "controlled source");
    return {
      inputs: controlledInputs(source.inputs),
      provenance: { kind: "controlled" },
    };
  }
  if (source.kind === "checked-baseline") {
    knownFields(source, ["kind", "baseline"], "checked baseline source");
    const context = checkedStressContext(record(source.baseline, "baseline"));
    if (!context)
      unsupported("expected an original baseline returned by the SDK");
    const { inputs, traderSlot, traderSlotIndex, transport } = context;
    return {
      inputs,
      provenance: {
        kind: "checked-baseline",
        traderSlot,
        traderSlotIndex,
        transport,
      },
    };
  }
  unsupported("expected a checked baseline or an explicitly controlled source");
}
