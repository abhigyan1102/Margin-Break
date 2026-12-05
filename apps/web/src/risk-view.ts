import {
  calculateUsdcTopUp,
  reverseStress,
  type PhoenixTokenAmount,
  type StressSource,
} from "@marginbreak/sdk";
import { controlledPortfolio } from "./demo.js";
import { descriptionList, element, setText } from "./dom.js";
import { bps, fixed, quote, tickUsd } from "./format.js";

export function usdcLots(value: FormDataEntryValue | null, label: string) {
  const match =
    typeof value === "string"
      ? /^(\d{1,12})(?:\.(\d{1,6}))?$/.exec(value.trim())
      : null;
  if (!match?.[1])
    throw new Error(`Enter ${label} as USDC with up to six decimal places.`);
  return (
    BigInt(match[1]) * 1_000_000n + BigInt((match[2] ?? "").padEnd(6, "0"))
  );
}

export function stressPlan(form: FormData) {
  const input = form.get("shock");
  if (
    typeof input !== "string" ||
    !/^[+-]?(?:[1-9]|[1-4]\d|50)$/.test(input.trim())
  ) {
    throw new Error("Enter a whole BTC move from −50 to 50, excluding zero.");
  }
  const percent = Number(input);
  return {
    path: {
      kind: "bps-grid",
      axis: "btc-mark",
      endBps: percent * 100,
      stepBps: 100,
    } as const,
    target: usdcLots(form.get("target"), "a target cushion"),
    budget: usdcLots(form.get("budget"), "an assumed budget"),
  };
}

export function reportedUsdc(amount: PhoenixTokenAmount) {
  return fixed(amount.value, amount.decimals, 2) + " USDC";
}

function dollars(lots: bigint) {
  return (lots < 0n ? "−" : "") + "$" + quote(lots < 0n ? -lots : lots);
}

export function renderDecision(
  panel: HTMLElement,
  source: StressSource,
  plan: ReturnType<typeof stressPlan>,
) {
  const group = (selector: string) => {
    const node = panel.querySelector<HTMLElement>(selector);
    if (!node) throw new Error("Missing scenario group");
    return node;
  };
  const result = reverseStress(source, plan.path);
  const summary = group(".stress-summary");
  const contributors = group(".stress-attribution");
  const buffer = group(".buffer-result");
  summary.replaceChildren();
  contributors.replaceChildren();
  buffer.replaceChildren();
  panel.hidden = false;
  const status = group(".stress-status");
  if ("reason" in result) {
    status.textContent = "BTC stress unavailable. " + result.reason;
    return;
  }

  const point = result.firstBreach ?? result.worst;
  const { tickSize, baseLotsDecimals } =
    result.assumptions.inputsAtBaseline.btc;
  const mark = tickUsd(point.btcMarkTicks, tickSize, baseLotsDecimals);
  status.textContent =
    result.status === "first-breach"
      ? `First sampled maintenance breach at ${bps(point.shockBps ?? 0)} (${mark} BTC).`
      : result.status === "already-below"
        ? "Starting cushion is already below maintenance."
        : "No maintenance breach on the tested grid.";
  descriptionList(summary, [
    [
      "Sampled BTC grid",
      `0% to ${bps(plan.path.endBps)} in 1% steps · ${result.range.pointCount} points`,
    ],
    [
      "Starting cushion",
      dollars(result.baseline.margin.maintenanceBufferQuoteLots),
    ],
    ["Worst cushion", dollars(result.worst.margin.maintenanceBufferQuoteLots)],
    [
      "Prior sampled cushion",
      result.previous
        ? dollars(result.previous.margin.maintenanceBufferQuoteLots)
        : "—",
    ],
  ]);
  const { attribution } = point;
  descriptionList(contributors, [
    [
      `Cushion at ${bps(point.shockBps ?? 0)}`,
      dollars(point.margin.maintenanceBufferQuoteLots),
    ],
    ["USDC collateral", dollars(attribution.usdcBalanceQuoteLots)],
    ["Discounted SOL", dollars(attribution.discountedSolQuoteLots)],
    ["Discounted BTC PnL", dollars(attribution.discountedBtcPnlQuoteLots)],
    ["Unsettled funding", dollars(attribution.unsettledFundingQuoteLots)],
    ["Maintenance contribution", dollars(attribution.maintenanceQuoteLots)],
  ]);

  const topUpSource =
    source.kind === "checked-baseline"
      ? {
          ...source,
          path: plan.path,
          asOfSlot: source.baseline.evidence.reference.slot,
        }
      : { ...source, path: plan.path };
  const topUp = calculateUsdcTopUp({
    action: "usdc-top-up",
    source: topUpSource,
    targetCushionQuoteLots: plan.target,
    terms: {
      source: "controlled",
      asset: "USDC",
      quoteDecimals: 6,
      availableQuoteLots: plan.budget,
      capQuoteLots: plan.budget,
      fixedCostQuoteLots: 0n,
      feeBps: 0,
      reserve: { value: 0n, decimals: 6 },
    },
  });
  if ("reason" in topUp) {
    descriptionList(buffer, [
      ["Hypothetical buffer unavailable", topUp.reason],
    ]);
    return;
  }
  const credit = topUp.report.summary.minimumTopUpQuoteLots;
  descriptionList(buffer, [
    ["Target at every point", quote(plan.target) + " USDC"],
    [
      "Hypothetical USDC credit",
      credit === null
        ? "Infeasible under assumed budget"
        : quote(BigInt(credit)) + " USDC",
    ],
  ]);
}

export function mountWhatIf() {
  const form = element<HTMLFormElement>("what-if-form");
  const output = element("what-if-decision");
  form.addEventListener("input", () => {
    output.hidden = true;
    setText("what-if-error", "");
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    output.hidden = true;
    setText("what-if-error", "");
    const values = new FormData(form);
    try {
      const inputs = {
        ...controlledPortfolio(),
        usdcQuoteLots: usdcLots(
          values.get("collateral"),
          "starting collateral",
        ),
        sol: null,
      };
      renderDecision(
        output,
        { kind: "controlled", inputs },
        stressPlan(values),
      );
    } catch (error) {
      setText(
        "what-if-error",
        error instanceof Error ? error.message : "Scenario unavailable.",
      );
    }
  });
}
