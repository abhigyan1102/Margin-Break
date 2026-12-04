export { readPhoenixBtcSnapshot } from "./phoenix/read.js";
export type { PhoenixBtcSnapshot, PhoenixReadOptions } from "./phoenix/read.js";
export { PhoenixReadError } from "./phoenix/wire.js";
export type {
  FixedPoint,
  PhoenixErrorCode,
  PhoenixTokenAmount,
} from "./phoenix/wire.js";

export const sdkStage = "phoenix-data" as const;
