import { checkedStressContext } from "../phoenix/margin-baseline.js";
import {
  maxMarkAgeSlots,
  maxStateAgeSlots,
  type PhoenixBtcMarginBaseline,
} from "../phoenix/read.js";
import {
  decodeStressInputs,
  decodeStressPath,
  decimal,
} from "../stress/evidence.js";
import { buildGrid, type StressPath } from "../stress/grid.js";
import {
  controlledInputs,
  knownFields,
  positiveTicks,
  record,
  StressInputError,
  unsupported,
  type ControlledStressInputs,
  type StressProvenance,
} from "../stress/input.js";
import { replayCollateralTwin } from "../twin/replay.js";

export type UsdcTopUpSource =
  | {
      readonly kind: "controlled";
      readonly inputs: ControlledStressInputs;
      readonly path: StressPath;
    }
  | {
      readonly kind: "checked-baseline";
      readonly baseline: PhoenixBtcMarginBaseline;
      readonly asOfSlot: bigint;
      readonly path: StressPath;
    }
  | {
      readonly kind: "collateral-twin";
      readonly reportJson: string;
      readonly leg: "reference" | "twin";
    };

export type TopUpProvenance =
  | { readonly kind: "controlled" }
  | {
      readonly kind: "checked-baseline";
      readonly transport: "default" | "caller-provided";
      readonly asOfSlot: bigint;
      readonly authority: string;
      readonly oldestStateSlot: bigint;
      readonly oldestPriceSlot: bigint;
      readonly traderSlot: bigint;
      readonly traderSlotIndex: number;
      readonly referenceSlot: bigint;
      readonly closingTraderSlot: bigint;
    }
  | {
      readonly kind: "collateral-twin-replay";
      readonly leg: "reference" | "twin";
      readonly evidence: "controlled" | "hypothetical";
      readonly reportJson: string;
    };

interface TopUpScenario {
  readonly inputs: ControlledStressInputs;
  readonly grid: ReturnType<typeof buildGrid>;
  readonly provenance: TopUpProvenance;
  readonly stressProvenance: StressProvenance;
}

export function topUpScenario(value: unknown): TopUpScenario {
  const source = record(value, "top-up source");
  if (source.kind === "controlled") {
    knownFields(source, ["kind", "inputs", "path"], "controlled top-up source");
    const inputs = controlledInputs(source.inputs);
    return {
      inputs,
      grid: buildGrid(inputs, source.path),
      provenance: { kind: "controlled" },
      stressProvenance: { kind: "controlled" },
    };
  }

  if (source.kind === "checked-baseline") {
    knownFields(
      source,
      ["kind", "baseline", "asOfSlot", "path"],
      "checked top-up source",
    );
    const checked = checkedStressContext(record(source.baseline, "baseline"));
    if (!checked) unsupported("expected an original SDK-checked baseline");
    const asOfSlot = positiveTicks(source.asOfSlot, "asOfSlot");
    const {
      inputs,
      authority,
      traderSlot,
      traderSlotIndex,
      referenceSlot,
      closingTraderSlot,
      oldestStateSlot,
      oldestPriceSlot,
      transport,
    } = checked;
    if (
      asOfSlot < referenceSlot ||
      asOfSlot < closingTraderSlot ||
      asOfSlot - oldestStateSlot > maxStateAgeSlots ||
      asOfSlot - oldestPriceSlot > maxMarkAgeSlots
    ) {
      unsupported("checked baseline is stale or inconsistent with asOfSlot");
    }
    return {
      inputs,
      grid: buildGrid(inputs, source.path),
      provenance: {
        kind: "checked-baseline",
        transport,
        authority,
        asOfSlot,
        traderSlot,
        traderSlotIndex,
        referenceSlot,
        closingTraderSlot,
        oldestStateSlot,
        oldestPriceSlot,
      },
      stressProvenance: {
        kind: "checked-baseline",
        transport,
        traderSlot,
        traderSlotIndex,
      },
    };
  }

  if (source.kind === "collateral-twin") {
    knownFields(
      source,
      ["kind", "reportJson", "leg"],
      "Collateral Twin top-up source",
    );
    if (
      typeof source.reportJson !== "string" ||
      (source.leg !== "reference" && source.leg !== "twin")
    ) {
      unsupported(
        "expected a canonical Collateral Twin report and a known leg",
      );
    }
    const replay = replayCollateralTwin(source.reportJson);
    if ("reason" in replay)
      throw new StressInputError(replay.status, replay.reason);
    const reference = decodeStressInputs(replay.report.inputs);
    const grid = buildGrid(reference, decodeStressPath(replay.report.path));
    const inputs =
      source.leg === "reference"
        ? reference
        : {
            ...reference,
            usdcQuoteLots: decimal(
              replay.report.summary.twin.usdcQuoteLots,
              "twin quote balance",
            ),
            sol: null,
          };
    return {
      inputs,
      grid,
      provenance: {
        kind: "collateral-twin-replay",
        leg: source.leg,
        evidence: source.leg === "reference" ? "controlled" : "hypothetical",
        reportJson: replay.json,
      },
      stressProvenance: { kind: "controlled" },
    };
  }

  unsupported(
    "expected controlled, checked, or replay-verified Collateral Twin inputs",
  );
}
