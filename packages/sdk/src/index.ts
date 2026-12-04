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

export const sdkStage = "margin-baseline" as const;
