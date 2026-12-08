import type { DemoPoint } from "./demo.js";
import { bps, fixed } from "./format.js";

export function twinPlotBounds(width: number) {
  return [width < 420 ? 53 : 66, width - 13] as const;
}

export function makeChart(
  canvas: HTMLCanvasElement,
  points: readonly DemoPoint[],
  firstBreach: number,
) {
  const context = canvas.getContext("2d");
  if (!context) return () => {};
  let selected = 0;
  const keys = points.flatMap((point) => [
    point.referenceCushion,
    point.twinCushion,
  ]);
  const max = keys.reduce(
    (highest, value) => (value > highest ? value : highest),
    0n,
  );
  const min = keys.reduce(
    (lowest, value) => (value < lowest ? value : lowest),
    0n,
  );
  // Coordinates use a bounded projection. The table and all value labels use exact lots.
  const tick = (max - min) / 4n || 1n;
  const unit = 10n ** BigInt(tick.toString().length - 1);
  const step = ((tick + unit - 1n) / unit) * unit;
  const top = (max / step + 1n) * step;
  const bottom = (min / step - 1n) * step;

  function draw() {
    const bounds = canvas.getBoundingClientRect();
    const { width, height } = bounds;
    if (width < 1 || height < 1 || !context) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.scale(ratio, ratio);
    const styles = getComputedStyle(canvas);
    const color = (name: string) => styles.getPropertyValue(name).trim();
    const compact = width < 420;
    const [left, right] = twinPlotBounds(width);
    const yTop = 15;
    const yEnd = height - 26;
    const x = (index: number) =>
      left + (index * (right - left)) / Math.max(1, points.length - 1);
    const y = (value: bigint) =>
      yTop +
      (Number(((top - value) * 100_000n) / (top - bottom)) * (yEnd - yTop)) /
        100_000;

    context.font = `${compact ? 10 : 11}px ui-monospace, monospace`;
    context.textBaseline = "middle";
    for (let level = bottom; level <= top; level += step) {
      const plotY = y(level);
      context.strokeStyle = color(level === 0n ? "--plot-text" : "--plot-grid");
      context.lineWidth = level === 0n ? 1.5 : 1;
      context.setLineDash(level === 0n ? [5, 4] : []);
      context.beginPath();
      context.moveTo(left, plotY);
      context.lineTo(right, plotY);
      context.stroke();
      context.fillStyle = color("--plot-tick");
      context.textAlign = "right";
      context.fillText(
        level === 0n ? "0" : fixed(level, 6, 0),
        left - 9,
        plotY,
      );
    }
    context.setLineDash([]);

    for (const [index, point] of points.entries()) {
      if (index % 2 !== 0) continue;
      context.fillStyle = color("--plot-tick");
      context.textAlign = index === points.length - 1 ? "right" : "center";
      context.fillText(bps(point.shockBps), x(index), height - 9);
    }

    const cursor = x(selected);
    context.strokeStyle = color("--plot-cursor");
    context.lineWidth = 1.5;
    context.setLineDash([2, 3]);
    context.beginPath();
    context.moveTo(cursor, yTop);
    context.lineTo(cursor, yEnd);
    context.stroke();
    context.setLineDash([]);

    function line(
      key: "referenceCushion" | "twinCushion",
      token: string,
      dashed: boolean,
    ) {
      if (!context) return;
      context.strokeStyle = color(token);
      context.lineWidth = 2.5;
      context.lineJoin = "round";
      context.setLineDash(dashed ? [7, 5] : []);
      context.beginPath();
      for (const [index, point] of points.entries()) {
        if (index === 0) context.moveTo(x(index), y(point[key]));
        else context.lineTo(x(index), y(point[key]));
      }
      context.stroke();
      context.setLineDash([]);
      if (!dashed) {
        context.fillStyle = color(token);
        for (const [index, point] of points.entries()) {
          context.beginPath();
          context.arc(x(index), y(point[key]), 2.2, 0, 2 * Math.PI);
          context.fill();
        }
      }
      const point = points[selected];
      if (!point) return;
      context.lineWidth = 2;
      context.fillStyle = color(token);
      context.strokeStyle = color("--plot-background");
      context.beginPath();
      if (dashed) context.rect(cursor - 5, y(point[key]) - 5, 10, 10);
      else context.arc(cursor, y(point[key]), 5.5, 0, 2 * Math.PI);
      context.fill();
      context.stroke();
    }

    line("twinCushion", "--plot-twin", true);
    line("referenceCushion", "--plot-reference", false);
    const breach = points[firstBreach];
    if (breach && selected !== firstBreach) {
      const breachX = x(firstBreach);
      const breachY = y(breach.referenceCushion);
      context.strokeStyle = color("--plot-text");
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(breachX, breachY - 5);
      context.lineTo(breachX + 5, breachY);
      context.lineTo(breachX, breachY + 5);
      context.lineTo(breachX - 5, breachY);
      context.closePath();
      context.stroke();
    }
  }

  const resizeObserver = new ResizeObserver(draw);
  resizeObserver.observe(canvas);
  return (index: number) => {
    selected = index;
    draw();
  };
}
