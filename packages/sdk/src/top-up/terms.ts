import {
  bigint,
  integer,
  knownFields,
  maxPriceTicks,
  record,
  unsupported,
} from "../stress/input.js";

export interface UsdcTopUpTerms {
  readonly source: "controlled";
  readonly asset: "USDC";
  readonly quoteDecimals: 6;
  readonly availableQuoteLots: bigint;
  readonly capQuoteLots: bigint;
  readonly fixedCostQuoteLots: bigint;
  readonly feeBps: number;
  readonly reserve: { readonly value: bigint; readonly decimals: number };
}

export function exactAmount(value: unknown, field: string): bigint {
  const amount = bigint(value, field);
  if (amount < 0n || amount > maxPriceTicks)
    unsupported(`${field} is outside the nonnegative signed quote-lot range`);
  return amount;
}

export function topUpTerms(value: unknown): UsdcTopUpTerms {
  const row = record(value, "USDC top-up terms");
  knownFields(
    row,
    [
      "source",
      "asset",
      "quoteDecimals",
      "availableQuoteLots",
      "capQuoteLots",
      "fixedCostQuoteLots",
      "feeBps",
      "reserve",
    ],
    "USDC top-up terms",
  );
  if (row.source !== "controlled")
    unsupported("expected explicit controlled balance and cost assumptions");
  if (row.asset !== "USDC" || row.quoteDecimals !== 6)
    unsupported("top-up terms must use six-decimal USDC quote lots");
  const feeBps = integer(row.feeBps, "feeBps");
  const reserve = record(row.reserve, "USDC reserve");
  knownFields(reserve, ["value", "decimals"], "USDC reserve");
  const decimals = integer(reserve.decimals, "reserve.decimals");
  if (feeBps < 0 || feeBps > 10_000)
    unsupported("feeBps is outside the supported range");
  if (decimals < 0 || decimals > 18)
    unsupported("reserve decimals are outside the supported range");
  return {
    source: "controlled",
    asset: "USDC",
    quoteDecimals: 6,
    availableQuoteLots: exactAmount(
      row.availableQuoteLots,
      "availableQuoteLots",
    ),
    capQuoteLots: exactAmount(row.capQuoteLots, "capQuoteLots"),
    fixedCostQuoteLots: exactAmount(
      row.fixedCostQuoteLots,
      "fixedCostQuoteLots",
    ),
    feeBps,
    reserve: { value: exactAmount(reserve.value, "reserve value"), decimals },
  };
}

export function reserveQuoteLots({
  value,
  decimals,
}: UsdcTopUpTerms["reserve"]): bigint {
  const scale = 10n ** BigInt(decimals);
  return exactAmount(
    (value * 1_000_000n + scale - 1n) / scale,
    "reserve quote lots",
  );
}

export function topUpCosts(principal: bigint, terms: UsdcTopUpTerms) {
  const fixedCostQuoteLots = principal === 0n ? 0n : terms.fixedCostQuoteLots;
  const variableFeeQuoteLots =
    (principal * BigInt(terms.feeBps) + 9_999n) / 10_000n;
  const debitQuoteLots = exactAmount(
    principal + fixedCostQuoteLots + variableFeeQuoteLots,
    "total debit quote lots",
  );
  return { fixedCostQuoteLots, variableFeeQuoteLots, debitQuoteLots };
}
