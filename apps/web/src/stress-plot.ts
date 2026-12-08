import { bindChartProbe } from "./chart-probe.js";
import { bps, money, quote } from "./format.js";

export interface PlotPoint {
  shockBps: number;
  cushion: bigint;
}

const observers = new WeakMap<HTMLElement, ResizeObserver>();

/** Bounded display coordinates only; all financial values are SDK outputs. */
export function renderStressPlot(
  container: HTMLElement,
  points: readonly PlotPoint[],
  initialIndex: number,
  readout: HTMLElement,
) {
  observers.get(container)?.disconnect();
  const bounds = (width: number) => [62, width - 10] as const;
  let selected = initialIndex;
  function draw() {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width < 1 || height < 1) return;
    const [left, right] = bounds(width);
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const top = points.reduce((a, p) => (p.cushion > a ? p.cushion : a), 0n);
    const bottom = points.reduce((a, p) => (p.cushion < a ? p.cushion : a), 0n);
    const span = top - bottom || 1n;
    const x = (index: number) =>
      left + (index * (right - left)) / Math.max(1, points.length - 1);
    const y = (value: bigint) =>
      16 +
      (Number(((top - value) * 100_000n) / span) * (height - 46)) / 100_000;
    function line(
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      kind: string,
    ) {
      const node = document.createElementNS(ns, "line");
      Object.entries({ x1, y1, x2, y2 }).forEach(([key, value]) =>
        node.setAttribute(key, String(value)),
      );
      node.setAttribute("class", kind);
      svg.append(node);
    }
    function label(value: string, px: number, py: number, anchor: string) {
      const node = document.createElementNS(ns, "text");
      node.setAttribute("x", String(px));
      node.setAttribute("y", String(py));
      node.setAttribute("text-anchor", anchor);
      node.textContent = value;
      svg.append(node);
    }
    line(left, y(0n), right, y(0n), "plot-zero");
    label("$0", left - 8, y(0n) + 4, "end");
    if (top !== 0n && y(0n) - y(top) >= 16)
      label(money(top), left - 8, 20, "end");
    if (bottom !== 0n && top !== bottom && y(bottom) - y(0n) >= 16)
      label(money(bottom), left - 8, height - 26, "end");
    line(x(selected), 8, x(selected), height - 22, "plot-probe");
    const curve = document.createElementNS(ns, "polyline");
    curve.setAttribute(
      "points",
      points.map((p, i) => `${x(i)},${y(p.cushion)}`).join(" "),
    );
    curve.setAttribute("class", "plot-series");
    svg.append(curve);
    points.forEach((p, i) => {
      const dot = document.createElementNS(ns, "circle");
      dot.setAttribute("cx", String(x(i)));
      dot.setAttribute("cy", String(y(p.cushion)));
      dot.setAttribute("r", i === selected ? "5.5" : "3");
      if (i === selected) dot.setAttribute("class", "plot-active-dot");
      svg.append(dot);
    });
    const first = points[0];
    const last = points.at(-1);
    if (first && last) {
      label(bps(first.shockBps), left, height - 4, "start");
      label(bps(last.shockBps), right, height - 4, "end");
    }
    container.replaceChildren(svg);
  }
  const observer = new ResizeObserver(draw);
  observers.set(container, observer);
  observer.observe(container);

  function select(index: number) {
    const point = points[index];
    if (!point) return;
    selected = index;
    const shift = (point.shockBps > 0 ? "+" : "") + bps(point.shockBps);
    const state =
      point.cushion < 0n
        ? "Below maintenance"
        : point.cushion === 0n
          ? "At equality"
          : "Above maintenance";
    const value = `${shift} BTC · ${quote(point.cushion, true)} USDC · ${state}`;
    container.setAttribute("aria-valuenow", String(index));
    container.setAttribute("aria-valuetext", value);
    readout.textContent = value + ". ";
    draw();
  }
  bindChartProbe(container, points.length, bounds, () => selected, select);
  select(initialIndex);
}
