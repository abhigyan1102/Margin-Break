import { PhoenixReadError, type FixedPoint } from "./wire.js";

const bps = 10_000n;
const maxSignedQuoteLots = (1n << 63n) - 1n;
const minSignedQuoteLots = -(1n << 63n);

export interface MarginInputs {
  usdcQuoteLots: bigint;
  baseLots: bigint;
  virtualQuoteLots: bigint;
  unsettledFundingQuoteLots: bigint;
  mark: FixedPoint;
  btc: {
    tickSize: bigint;
    baseLotsDecimals: number;
    leverageTiers: readonly {
      maxSizeBaseLots: bigint;
      maxLeverage: FixedPoint;
    }[];
    maintenanceBps: number;
    positivePnlBps: number;
  };
  sol: {
    nativeBalance: bigint;
    index: FixedPoint;
    tickSize: bigint;
    baseLotsDecimals: number;
    maxGlobalBalance: bigint;
    minMarginDiscountBps: number;
    maxMarginDiscountBps: number;
  } | null;
}

export type MarginInputsAtTicks = Omit<MarginInputs, "mark" | "sol"> & {
  markTicks: bigint;
  sol:
    | (Omit<NonNullable<MarginInputs["sol"]>, "index"> & { indexTicks: bigint })
    | null;
};

function unsupported(detail: string): never {
  throw new PhoenixReadError("unsupported-margin", "margin math", detail);
}

function powerOfTen(decimals: number): bigint {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 30) {
    unsupported("unsupported fixed-point scale");
  }
  return 10n ** BigInt(decimals);
}

function quoteLots(value: bigint): bigint {
  if (value < minSignedQuoteLots || value > maxSignedQuoteLots)
    unsupported("outside signed quote-lot range");
  return value;
}

function factor(value: number): bigint {
  if (!Number.isInteger(value) || value < 0 || value > 10_000)
    unsupported("invalid BPS factor");
  return BigInt(value);
}

/** Rise marketParamsStore.priceUsdToTicks, with positive half-up rounding. */
function ticks(
  price: FixedPoint,
  tickSize: bigint,
  baseLotsDecimals: number,
  requireExact: boolean,
): bigint {
  if (price.value <= 0n || tickSize <= 0n)
    unsupported("price and tick size must be positive");
  const numerator = price.value * 1_000_000n;
  const denominator =
    powerOfTen(price.decimals) * powerOfTen(baseLotsDecimals) * tickSize;
  if (requireExact && numerator % denominator !== 0n)
    unsupported("REST price is off the market tick grid");
  const rounded = (2n * numerator + denominator) / (2n * denominator);
  if (rounded <= 0n) unsupported("price rounds to zero ticks");
  return quoteLots(rounded);
}

function leverageFor(
  size: bigint,
  tiers: MarginInputs["btc"]["leverageTiers"],
): bigint {
  if (tiers.length === 0) unsupported("missing leverage tiers");
  let previous: { upper: bigint; leverage: bigint } | undefined;
  let selected: bigint | undefined;
  for (const [index, tier] of tiers.entries()) {
    if (!Object.hasOwn(tiers, index) || tier == null)
      unsupported("leverage tiers contain a missing element");
    const upper = tier.maxSizeBaseLots;
    const scale = powerOfTen(tier.maxLeverage.decimals);
    const leverage = tier.maxLeverage.value / scale;
    if (
      upper <= (previous?.upper ?? 0n) ||
      leverage < 1n ||
      tier.maxLeverage.value % scale !== 0n
    ) {
      unsupported("unsupported leverage tier");
    }
    if (selected === undefined && size <= upper) {
      if (previous !== undefined) {
        const width = upper - previous.upper;
        selected =
          (previous.leverage * (upper - size) +
            leverage * (size - previous.upper)) /
          width;
      } else {
        selected = leverage;
      }
    }
    previous = { upper, leverage };
  }
  return selected ?? 1n;
}

function solValues(sol: NonNullable<MarginInputsAtTicks["sol"]>) {
  if (sol.nativeBalance <= 0n || sol.nativeBalance > sol.maxGlobalBalance) {
    unsupported("invalid SOL balance or global cap");
  }
  const minimum = factor(sol.minMarginDiscountBps);
  const maximum = factor(sol.maxMarginDiscountBps);
  if (maximum < minimum) unsupported("invalid SOL discount curve");
  const indexTicks = positiveTicks(sol.indexTicks);
  const nativeUnitsPerBaseLot = powerOfTen(9 - sol.baseLotsDecimals);
  const notional = quoteLots(
    (sol.nativeBalance * indexTicks * sol.tickSize) / nativeUnitsPerBaseLot,
  );
  const retention =
    bps -
    minimum -
    ((maximum - minimum) * sol.nativeBalance) / sol.maxGlobalBalance;
  return { notional, discounted: (notional * retention) / bps };
}

export function computeMargin(
  inputs: MarginInputs,
  requireExactPrices = false,
) {
  const { btc, mark, sol } = inputs;
  return computeMarginAtTicks({
    ...inputs,
    markTicks: ticks(
      mark,
      btc.tickSize,
      btc.baseLotsDecimals,
      requireExactPrices,
    ),
    sol:
      sol === null
        ? null
        : {
            ...sol,
            indexTicks: ticks(
              sol.index,
              sol.tickSize,
              sol.baseLotsDecimals,
              requireExactPrices,
            ),
          },
  });
}

function positiveTicks(ticks: bigint): bigint {
  if (ticks <= 0n) unsupported("price ticks must be positive");
  return quoteLots(ticks);
}

/** Position-only RiskView arithmetic in raw quote lots on the market tick grids. */
export function computeMarginAtTicks(inputs: MarginInputsAtTicks) {
  const { btc, baseLots, virtualQuoteLots, unsettledFundingQuoteLots } = inputs;
  if (baseLots === 0n) unsupported("BTC position is empty");
  const size = baseLots < 0n ? -baseLots : baseLots;
  const markTicks = positiveTicks(inputs.markTicks);
  const signedPositionValue = quoteLots(markTicks * btc.tickSize * baseLots);
  const unrealizedPnl = quoteLots(
    quoteLots(virtualQuoteLots) + signedPositionValue,
  );
  const positivePnlBps = factor(btc.positivePnlBps);
  const discountedPnl =
    unrealizedPnl > 0n
      ? (unrealizedPnl * positivePnlBps + bps - 1n) / bps
      : unrealizedPnl;
  const leverage = leverageFor(size, btc.leverageTiers);
  const initialMargin = quoteLots(
    (size * markTicks * btc.tickSize + leverage - 1n) / leverage,
  );
  const maintenanceMargin = (initialMargin * factor(btc.maintenanceBps)) / bps;
  const spot =
    inputs.sol === null
      ? { notional: 0n, discounted: 0n }
      : solValues(inputs.sol);
  const effectiveCollateral = quoteLots(
    quoteLots(inputs.usdcQuoteLots) +
      discountedPnl +
      quoteLots(unsettledFundingQuoteLots) +
      spot.discounted,
  );
  const maintenanceBuffer = quoteLots(effectiveCollateral - maintenanceMargin);

  return {
    markTicks,
    signedPositionValueQuoteLots: signedPositionValue,
    unrealizedPnlQuoteLots: unrealizedPnl,
    discountedUnrealizedPnlQuoteLots: discountedPnl,
    unsettledFundingQuoteLots,
    solNotionalQuoteLots: spot.notional,
    discountedSolQuoteLots: spot.discounted,
    initialMarginQuoteLots: initialMargin,
    maintenanceMarginQuoteLots: maintenanceMargin,
    effectiveCollateralQuoteLots: effectiveCollateral,
    maintenanceBufferQuoteLots: maintenanceBuffer,
    belowMaintenance: maintenanceBuffer < 0n,
  };
}
