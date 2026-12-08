import { candleBounds, drawCandles } from "./candle-chart.js";
import {
  buildCandlePath,
  densities,
  parseTurningPoints,
  paths,
  type PathCandle,
} from "./candle-path.js";
import { bindChartProbe } from "./chart-probe.js";
import type { buildDemo } from "./demo.js";
import { descriptionList, element, setText } from "./dom.js";
import { quote, tickUsd } from "./format.js";

interface CandleConfig {
  prefix: "" | "btc-";
  asset: "BTC" | "SOL";
  price: (ticks: bigint) => string;
  twin?: bigint;
  build: (
    pattern: string,
    custom: readonly number[],
    count: (typeof densities)[number],
  ) => { candles: PathCandle[]; detail?: string };
}

export function createCandlePanel(config: CandleConfig) {
  const { prefix, asset, price } = config;
  const template = element<HTMLTemplateElement>("candle-template");
  const fragment = template.content.cloneNode(true) as DocumentFragment;
  fragment.querySelectorAll<HTMLElement>("[id]").forEach((node) => {
    node.id = prefix + node.id;
  });
  for (const attribute of ["for", "aria-labelledby", "aria-describedby"]) {
    fragment.querySelectorAll<HTMLElement>(`[${attribute}]`).forEach((node) => {
      const ids = node.getAttribute(attribute)!.split(" ");
      node.setAttribute(attribute, ids.map((id) => prefix + id).join(" "));
    });
  }
  const mount = element(prefix + "candle-mount");
  mount.append(fragment);
  const local = <T extends HTMLElement>(id: string) => element<T>(prefix + id);
  const put = (id: string, text: string) => setText(prefix + id, text);
  const panel = local("candle-panel");
  const plot = local("candle-plot");
  const canvas = local<HTMLCanvasElement>("candle-canvas");
  const slider = local<HTMLInputElement>("candle-step");
  const pattern = local<HTMLSelectElement>("candle-pattern");
  const density = local<HTMLSelectElement>("candle-density");
  const form = local<HTMLFormElement>("candle-custom");
  const turns = local<HTMLInputElement>("candle-turns");
  const results = local("candle-results");
  const detail = document.createElement("p");
  detail.className = "candle-extra";
  detail.hidden = true;
  local("candle-breach").after(detail);
  const twin = config.twin;
  if (asset === "BTC") {
    put("candle-title", "Simulated BTC path");
    panel.querySelector(".candle-header p")!.textContent =
      "Synthetic candles · USDC collateral";
    plot.setAttribute("aria-label", "Inspect simulated BTC candles");
    form.querySelector("label")!.textContent = "BTC moves from baseline (%)";
    turns.value = "0, 10, -4, 8";
    pattern.options[0]!.text = "Choppy move";
    pattern.options[1]!.text = "Reversal";
    pattern.options[2]!.text = "Range then move";
    const help = document.createElement("p");
    help.className = "btc-path-note";
    help.textContent =
      "Presets end at your entered BTC move. Custom turning points set their own endpoint.";
    panel.querySelector(".candle-header")!.after(help);
  }
  let custom = parseTurningPoints(turns.value) ?? [0, -800];
  let candles: PathCandle[] = [];
  let selected = 0;

  const draw = () => drawCandles(canvas, candles, selected, twin, price);
  new ResizeObserver(draw).observe(plot);

  function select(index: number) {
    const point = candles[index];
    if (!point) return;
    selected = index;
    slider.value = String(index);
    const label = `Candle ${index + 1} of ${candles.length}`;
    const state =
      point.cushion < 0n
        ? "Below maintenance"
        : point.cushion === 0n
          ? "At equality"
          : "Above maintenance";
    const reference = quote(point.cushion, true);
    const cushionReadout =
      twin === undefined
        ? `Closing cushion ${reference} USDC`
        : `SOL reference ${reference} USDC · USDC twin ${quote(twin, true)} USDC`;
    put("candle-point", `${label} · ${state}`);
    descriptionList(local("candle-values"), [
      ["Open", price(point.open)],
      ["High", price(point.high)],
      ["Low", price(point.low)],
      ["Close", price(point.close)],
    ]);
    put("candle-cushions", cushionReadout);
    plot.setAttribute("aria-valuenow", String(index));
    const spoken = `${label}. Open ${price(point.open)}, high ${price(point.high)}, low ${price(point.low)}, close ${price(point.close)}. ${cushionReadout}. ${state}.`;
    plot.setAttribute("aria-valuetext", spoken);
    slider.setAttribute("aria-valuetext", spoken);
    draw();
  }

  function recompute() {
    form.hidden = pattern.value !== "custom";
    put("candle-notice", "");
    turns.removeAttribute("aria-invalid");
    const samples =
      densities.find((count) => String(count) === density.value) ?? 96;
    try {
      const result = config.build(pattern.value, custom, samples);
      candles = result.candles;
      detail.textContent = result.detail ?? "";
      detail.hidden = !result.detail;
      const first = candles.findIndex((candle) => candle.cushion < 0n);
      put(
        "candle-breach",
        first === -1
          ? "No close below maintenance."
          : `First close below maintenance: candle ${first + 1}.`,
      );
      slider.max = String(candles.length - 1);
      bindChartProbe(
        plot,
        candles.length,
        candleBounds,
        () => selected,
        select,
      );
      results.hidden = false;
      select(Math.max(0, first));
    } catch {
      candles = [];
      results.hidden = true;
      put("candle-notice", "The SDK could not verify this simulated path.");
    }
  }

  pattern.addEventListener("change", recompute);
  density.addEventListener("change", recompute);
  slider.addEventListener("input", () => select(Number(slider.value)));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = parseTurningPoints(turns.value);
    if (values) {
      custom = values;
      recompute();
    } else {
      turns.setAttribute("aria-invalid", "true");
      put(
        "candle-notice",
        "Invalid turning points. Showing the last valid path.",
      );
    }
  });
  return { panel, recompute };
}

export function mountCandles(demo: ReturnType<typeof buildDemo>) {
  const { panel, recompute } = createCandlePanel({
    prefix: "",
    asset: "SOL",
    twin: demo.startingCushion,
    price: (ticks) =>
      tickUsd(ticks, demo.sol.tickSize, demo.sol.baseLotsDecimals),
    build: (shape, custom, count) => {
      const preset = paths[shape as keyof typeof paths];
      return {
        candles: buildCandlePath(
          demo,
          preset ?? custom,
          count,
          preset !== undefined,
        ),
      };
    },
  });
  const button = element<HTMLButtonElement>("candle-toggle");
  const sweep = element("demo");
  button.hidden = false;
  button.addEventListener("click", () => {
    const show = panel.hidden;
    button.setAttribute("aria-pressed", String(show));
    sweep.hidden = show;
    panel.hidden = !show;
    if (show) recompute();
  });
}
