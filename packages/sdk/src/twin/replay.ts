import { invalid, record, unsupported } from "../stress/input.js";
import { stressFailure } from "../stress/reverse.js";
import { decodeStressInputs, decodeStressPath } from "../stress/evidence.js";
import {
  isTwinV1,
  runCollateralTwin,
  type CollateralTwinPath,
  type CollateralTwinResult,
} from "./collateral-twin.js";

// The 1,024-point grid and bounded market data fit comfortably within this size.
const maxReportCharacters = 64_000;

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
      { kind: "controlled", inputs: decodeStressInputs(row.inputs) },
      decodeStressPath(row.path) as CollateralTwinPath,
    );
    if ("reason" in result) return result;
    if (json !== result.json)
      invalid("report is noncanonical or contradicts the recomputed evidence");
    return { ...result, origin: "replayed" };
  } catch (error) {
    return stressFailure(error, null);
  }
}
