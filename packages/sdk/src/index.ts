export {
  readPhoenixBtcMarginBaseline,
  readPhoenixBtcSnapshot,
} from "./phoenix/read.js";
export type {
  PhoenixBtcMarginBaseline,
  PhoenixBtcSnapshot,
  PhoenixReadOptions,
} from "./phoenix/read.js";
export { PhoenixReadError } from "./phoenix/wire.js";
export type {
  FixedPoint,
  PhoenixErrorCode,
  PhoenixTokenAmount,
} from "./phoenix/wire.js";

export const sdkStage = "collateral-twin" as const;

export { reverseStress } from "./stress/reverse.js";
export { maxStressPoints } from "./stress/grid.js";
export type { StressAxis, StressPath } from "./stress/grid.js";
export type {
  ControlledStressInputs,
  StressProvenance,
  StressSource,
} from "./stress/input.js";
export type {
  ReverseStressResult,
  StressAttribution,
  StressPoint,
  StressRange,
} from "./stress/reverse.js";

export { runCollateralTwin } from "./twin/collateral-twin.js";
export { replayCollateralTwin } from "./twin/replay.js";
export type {
  CollateralTwinPath,
  CollateralTwinReport,
  CollateralTwinResult,
  CollateralTwinSource,
} from "./twin/collateral-twin.js";
