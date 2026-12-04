import type { PhoenixBtcMarginBaseline } from "../phoenix/read.js";
import {
  decodeStressInputs,
  decodeStressPath,
  decimal,
} from "../stress/evidence.js";
import { invalid, record, unsupported } from "../stress/input.js";
import { stressFailure } from "../stress/reverse.js";
import {
  calculateUsdcTopUp,
  isTopUpV1,
  type UsdcTopUpResult,
} from "./calculate.js";
import type { UsdcTopUpSource } from "./source.js";
import { topUpTerms } from "./terms.js";

// Accommodates the explicit 1,024-point grid and an embedded bounded twin report.
const maxReportCharacters = 160_000;

function decodeTerms(value: unknown) {
  const row = record(value, "report top-up terms");
  const reserve = record(row.reserve, "report USDC reserve");
  return topUpTerms({
    ...row,
    availableQuoteLots: decimal(row.availableQuoteLots, "availableQuoteLots"),
    capQuoteLots: decimal(row.capQuoteLots, "capQuoteLots"),
    fixedCostQuoteLots: decimal(row.fixedCostQuoteLots, "fixedCostQuoteLots"),
    reserve: { ...reserve, value: decimal(reserve.value, "reserve value") },
  });
}

function decodeSource(
  row: Record<string, unknown>,
  baseline: PhoenixBtcMarginBaseline | undefined,
): UsdcTopUpSource {
  const source = record(row.provenance, "report source");
  if (source.kind === "controlled") {
    return {
      kind: "controlled",
      inputs: decodeStressInputs(row.inputs),
      path: decodeStressPath(row.path),
    };
  }
  if (source.kind === "checked-baseline") {
    if (!baseline)
      unsupported("checked replay requires the original SDK-checked baseline");
    return {
      kind: "checked-baseline",
      baseline,
      asOfSlot: decimal(source.asOfSlot, "asOfSlot"),
      path: decodeStressPath(row.path),
    };
  }
  if (source.kind === "collateral-twin-replay") {
    if (
      typeof source.reportJson !== "string" ||
      (source.leg !== "reference" && source.leg !== "twin")
    ) {
      invalid("malformed Collateral Twin replay source");
    }
    return {
      kind: "collateral-twin",
      reportJson: source.reportJson,
      leg: source.leg,
    };
  }
  unsupported("unknown top-up report provenance");
}

/** Recomputes a canonical top-up report. Checked provenance needs an SDK-issued baseline. */
export function replayUsdcTopUp(
  json: string,
  baseline?: PhoenixBtcMarginBaseline,
): UsdcTopUpResult {
  try {
    if (
      typeof json !== "string" ||
      json.length === 0 ||
      json.length > maxReportCharacters
    ) {
      invalid("expected a bounded canonical USDC top-up report");
    }
    let raw: unknown;
    try {
      raw = JSON.parse(json);
    } catch {
      invalid("malformed USDC top-up JSON");
    }
    const row = record(raw, "USDC top-up report");
    if (!isTopUpV1(row))
      unsupported("unsupported top-up report format, version or model");
    const result = calculateUsdcTopUp({
      action: "usdc-top-up",
      source: decodeSource(row, baseline),
      terms: decodeTerms(row.terms),
      targetCushionQuoteLots: decimal(
        row.targetCushionQuoteLots,
        "target cushion",
      ),
    });
    if ("reason" in result) return result;
    if (json !== result.json)
      invalid("report is noncanonical or contradicts the recomputed evidence");
    return { ...result, origin: "replayed" };
  } catch (error) {
    return stressFailure(error, null);
  }
}
