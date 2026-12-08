import { mountCandles } from "./candle-view.js";
import { bindChartProbe } from "./chart-probe.js";
import { makeChart, twinPlotBounds } from "./chart.js";
import {
  buildDemo,
  controlledTerms,
  defaultTarget,
  targets,
  topUps,
} from "./demo.js";
import { element, setText } from "./dom.js";
import { bps, fixed, lotCount, quote, tickUsd } from "./format.js";

export function mountDemo() {
  const demo = buildDemo();
  const { points, firstBreach, previous, sol, inputs } = demo;
  const slider = element<HTMLInputElement>("shock");
  const targetOptions = element("targets");
  const startingPoint = points[0];
  const end = points.at(-1);
  if (!startingPoint || !end) throw new Error("The scenario grid is empty");

  slider.max = String(points.length - 1);
  slider.value = String(firstBreach.index);
  setText(
    "plot-breach",
    "First sampled breach: " + bps(firstBreach.shockBps ?? 0),
  );
  setText(
    "btc-mark",
    tickUsd(inputs.markTicks, inputs.btc.tickSize, inputs.btc.baseLotsDecimals),
  );
  setText(
    "btc-position",
    fixed(inputs.baseLots, inputs.btc.baseLotsDecimals, 4) + " BTC",
  );
  setText(
    "first-breach",
    bps(firstBreach.shockBps ?? 0) +
      " · " +
      quote(BigInt(firstBreach.cushionQuoteLots), true),
  );
  setText(
    "prior-point",
    bps(previous.shockBps ?? 0) +
      " · " +
      (BigInt(previous.cushionQuoteLots) === 0n
        ? "At equality"
        : quote(BigInt(previous.cushionQuoteLots), true)),
  );
  setText(
    "topup-scope",
    "Across the full " +
      bps(startingPoint.shockBps) +
      " to " +
      bps(end.shockBps) +
      " grid. Amounts in USDC.",
  );
  setText(
    "fixed-detail",
    "Equal starting cushion " +
      quote(demo.startingCushion) +
      " USDC. The reference holds " +
      fixed(sol.nativeBalance, 9, 2) +
      " SOL and " +
      quote(inputs.usdcQuoteLots) +
      " USDC. The twin replaces the haircut-adjusted SOL contribution with " +
      quote(demo.twinContribution) +
      " USDC.",
  );
  for (const value of targets) {
    const label = document.createElement("label");
    const option = document.createElement("input");
    const amount = document.createElement("span");
    option.type = "radio";
    option.name = "target";
    option.value = String(value);
    option.checked = value === defaultTarget;
    amount.textContent = quote(value);
    label.append(option, amount);
    targetOptions.append(label);
  }

  const rows = points.map((point) => {
    const row = document.createElement("tr");
    const heading = document.createElement("th");
    heading.scope = "row";
    heading.textContent = bps(point.shockBps);
    const reference = document.createElement("td");
    reference.textContent = lotCount(point.referenceCushion);
    const twin = document.createElement("td");
    twin.textContent = lotCount(point.twinCushion);
    row.append(heading, reference, twin);
    return row;
  });
  element("grid-rows").replaceChildren(...rows);

  const plot = element("twin-plot");
  const draw = makeChart(
    element<HTMLCanvasElement>("chart"),
    points,
    firstBreach.index,
  );

  function showPoint() {
    const index = Number(slider.value);
    const point = points[index];
    if (!point) return;
    const shock = bps(point.shockBps);
    const indexPrice = tickUsd(
      point.solIndexTicks,
      sol.tickSize,
      sol.baseLotsDecimals,
    );
    const label =
      point.referenceCushion === 0n
        ? "At equality"
        : point.referenceBelowMaintenance
          ? "Below maintenance"
          : "Above maintenance";
    setText("shock-value", shock);
    slider.setAttribute("aria-valuetext", shock + " · SOL index " + indexPrice);
    setText("index-price", "SOL " + indexPrice);
    const reference = quote(point.referenceCushion, true);
    const twin = quote(point.twinCushion, true);
    setText("reference-cushion", reference);
    setText("twin-cushion", twin);
    setText("plot-reference", reference);
    setText("plot-twin", twin);
    plot.setAttribute("aria-valuenow", String(index));
    plot.setAttribute(
      "aria-valuetext",
      `${shock} SOL index move. SOL reference ${reference} USDC, ${label}. USDC twin ${twin} USDC.`,
    );
    setText("reference-state", label);
    element("reference-cushion").classList.toggle(
      "negative",
      point.referenceBelowMaintenance,
    );
    draw(index);
  }

  function showTopUps(target: bigint) {
    try {
      const { reference, twin } = topUps(demo.json, target);
      const credit = (summary: typeof reference) =>
        summary.minimumTopUpQuoteLots === null
          ? "Infeasible"
          : quote(BigInt(summary.minimumTopUpQuoteLots));
      const fee = bps(controlledTerms.feeBps);
      const reserve = quote(BigInt(reference.reserveQuoteLots));
      setText("reference-topup", credit(reference));
      setText("twin-topup", credit(twin));
      setText(
        "topup-term-line",
        fee +
          " fee + " +
          quote(controlledTerms.fixedCostQuoteLots) +
          " fixed · " +
          reserve +
          " reserved",
      );
      const limited = reference.limits.map((limit) =>
        limit === "cap" ? "the credit cap" : "available balance after reserve",
      );
      const proof =
        limited.length > 0
          ? "The reference exceeds " + limited.join(" and ") + "."
          : reference.oneLotLess
            ? "One quote lot less leaves the reference below target."
            : "The SDK checks every point. Equality passes.";
      setText("topup-proof", proof);
      setText(
        "funding-detail",
        "Controlled funding assumptions use " +
          quote(controlledTerms.availableQuoteLots) +
          " USDC available, a " +
          quote(controlledTerms.capQuoteLots) +
          " USDC credit cap, an upward-rounded " +
          reserve +
          " USDC reserve, " +
          fee +
          " proportional fee and " +
          quote(controlledTerms.fixedCostQuoteLots) +
          " USDC fixed cost. BTC funding is " +
          quote(inputs.unsettledFundingQuoteLots, true) +
          " USDC.",
      );
    } catch {
      setText("reference-topup", "Unavailable");
      setText("twin-topup", "Unavailable");
      setText("topup-proof", "The SDK could not verify this top-up.");
    }
  }

  bindChartProbe(
    plot,
    points.length,
    twinPlotBounds,
    () => Number(slider.value),
    (index) => {
      slider.value = String(index);
      showPoint();
    },
  );
  slider.addEventListener("input", showPoint);
  targetOptions.addEventListener("change", (event) => {
    const option = event.target;
    if (option instanceof HTMLInputElement && option.checked) {
      showTopUps(BigInt(option.value));
    }
  });
  element("fixed-context").hidden = false;
  element("demo").hidden = false;
  showPoint();
  showTopUps(defaultTarget);
  mountCandles(demo);
}
