import {
  controlledInputs,
  invalid,
  record,
  unsupported,
} from "../stress/input.js";
import { stressFailure } from "../stress/reverse.js";
import {
  isTwinV1,
  runCollateralTwin,
  type CollateralTwinPath,
  type CollateralTwinResult,
} from "./collateral-twin.js";

// The 1,024-point grid and bounded market data fit comfortably within this size.
const maxReportCharacters = 64_000;

function decimal(value: unknown, field: string): bigint {
  if (typeof value !== "string" || !/^(0|-?[1-9][0-9]{0,19})$/.test(value)) {
    invalid(`${field} must be a canonical decimal integer string`);
  }
  return BigInt(value);
}

function decodeInputs(value: unknown) {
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

function decodePath(value: unknown): CollateralTwinPath {
  const path = record(value, "report path");
  // runCollateralTwin validates the path discriminator, scalar types and shape.
  return (
    path.kind === "tick-grid"
      ? {
          ...path,
          endTicks: decimal(path.endTicks, "endTicks"),
          stepTicks: decimal(path.stepTicks, "stepTicks"),
        }
      : path
  ) as CollateralTwinPath;
}

/** Recomputes the complete evidence and accepts only the exact canonical controlled report. */
export function replayCollateralTwin(json: string): CollateralTwinResult {
  try {
    if (
      typeof json !== "string" ||
      json.length === 0 ||
      json.length > maxReportCharacters
    ) {
      invalid("expected a bounded canonical Collateral Twin JSON report");
    }
    let raw: unknown;
    try {
      raw = JSON.parse(json);
    } catch {
      invalid("malformed Collateral Twin JSON");
    }
    const row = record(raw, "Collateral Twin report");
    if (!isTwinV1(row))
      unsupported(
        "unsupported Collateral Twin report format, version or model",
      );

    const result = runCollateralTwin(
      { kind: "controlled", inputs: decodeInputs(row.inputs) },
      decodePath(row.path),
    );
    if ("reason" in result) return result;
    if (json !== result.json)
      invalid("report is noncanonical or contradicts the recomputed evidence");
    return { ...result, origin: "replayed" };
  } catch (error) {
    return stressFailure(error, null);
  }
}
