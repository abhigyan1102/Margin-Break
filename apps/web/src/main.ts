import { sdkStage } from "@marginbreak/sdk";

const status = document.querySelector("#sdk-status");

if (!status) {
  throw new Error("Missing SDK status element");
}

status.textContent =
  "SDK stage: " + sdkStage + ". Risk analysis is not available yet.";
