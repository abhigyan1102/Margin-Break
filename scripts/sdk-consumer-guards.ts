import {
  PhoenixReadError,
  readPhoenixBtcMarginBaseline,
  readPhoenixBtcSnapshot,
  readPhoenixBtcTraderObservation,
  replayCollateralTwin,
  type PhoenixReadOptions,
} from "@marginbreak/sdk";
import { twinJson } from "./controlled-twin.js";

const options: PhoenixReadOptions = {
  fetch: () => {
    throw new Error("The smoke test must stay offline");
  },
};
for (const read of [
  readPhoenixBtcTraderObservation,
  readPhoenixBtcSnapshot,
  readPhoenixBtcMarginBaseline,
]) {
  try {
    await read("invalid-address", options);
    throw new Error("The invalid authority was accepted");
  } catch (error) {
    if (
      !(error instanceof PhoenixReadError) ||
      error.code !== "invalid-authority"
    ) {
      throw error;
    }
  }
}

const modified = replayCollateralTwin(twinJson + "\n");
if (modified.status !== "invalid" || !("reason" in modified)) {
  throw new Error("Replay accepted noncanonical bytes");
}
console.log("Invalid authority and noncanonical replay rejected");
