import type { PathCandle } from "./candle-path.js";

export function candleBounds(width: number) {
  return [10, width - 55] as const;
}

export function drawCandles(
  canvas: HTMLCanvasElement,
  candles: readonly PathCandle[],
  selected: number,
  twin: bigint | undefined,
  price: (ticks: bigint) => string,
) {
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas.getBoundingClientRect();
  if (!ctx || width < 70 || height < 80 || !candles.length) return;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.scale(ratio, ratio);
  const [left, right] = candleBounds(width);
  const stride = (right - left) / (candles.length - 1);
  const x = (index: number) => left + index * stride;
  const priceTop = 16;
  const priceBottom = Math.round(height * 0.62);
  const riskTop = priceBottom + 27;
  const bottom = height - 24;
  const high = candles.reduce(
    (max, point) => (point.high > max ? point.high : max),
    0n,
  );
  const low = candles.reduce(
    (min, point) => (point.low < min ? point.low : min),
    high,
  );
  const maxCushion = candles.reduce(
    (max, point) => (point.cushion > max ? point.cushion : max),
    twin ?? 0n,
  );
  const minCushion = candles.reduce(
    (min, point) => (point.cushion < min ? point.cushion : min),
    0n,
  );
  const project = (
    value: bigint,
    min: bigint,
    max: bigint,
    top: number,
    end: number,
  ) =>
    top +
    (Number(((max - value) * 100_000n) / (max - min || 1n)) * (end - top)) /
      100_000;
  const py = (value: bigint) =>
    project(value, low, high, priceTop, priceBottom);
  const cy = (value: bigint) =>
    project(value, minCushion - 5000n, maxCushion + 5000n, riskTop, bottom);

  function line(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    dash: number[] = [],
  ) {
    if (!ctx) return;
    ctx.strokeStyle = color;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.font = "11px system-ui";
  ctx.fillStyle = "#d2d2d7";
  ctx.textBaseline = "middle";
  const divisions = 5;
  for (let row = 0; row <= divisions; row++) {
    const value = high - ((high - low) * BigInt(row)) / BigInt(divisions);
    const y = py(value);
    line(left, y, right, y, "#45454b");
    ctx.fillText(price(value), right + 7, y);
  }

  const cursor = x(selected);
  ctx.fillStyle = "#ffffff14";
  ctx.fillRect(
    cursor - Math.max(2, stride / 2),
    priceTop,
    Math.max(4, stride),
    bottom - priceTop,
  );
  const bodyWidth = Math.max(1, Math.min(7, stride * 0.65));
  candles.forEach((candle, index) => {
    const cx = x(index);
    const rises = candle.close >= candle.open;
    const color = rises ? "#82c5ff" : "#fa987f";
    line(cx, py(candle.high), cx, py(candle.low), color);
    const y = Math.min(py(candle.open), py(candle.close));
    const size = Math.max(1.5, Math.abs(py(candle.open) - py(candle.close)));
    if (rises && bodyWidth > 2) {
      ctx.fillStyle = "#1d1d1f";
      ctx.fillRect(cx - bodyWidth / 2, y, bodyWidth, size);
      ctx.strokeStyle = color;
      ctx.strokeRect(cx - bodyWidth / 2, y, bodyWidth, size);
    } else {
      ctx.fillStyle = color;
      ctx.fillRect(cx - bodyWidth / 2, y, bodyWidth, size);
    }
  });

  line(left, cy(0n), right, cy(0n), "#b4b4be", [4, 4]);
  if (twin !== undefined)
    line(left, cy(twin), right, cy(twin), "#f5f5f7", [2, 4]);
  ctx.fillStyle = "#d2d2d7";
  ctx.fillText("Zero", right + 7, cy(0n));
  ctx.fillText("USDC cushion at close", left, priceBottom + 16);
  ctx.fillText("1", left, height - 9);
  ctx.textAlign = "right";
  ctx.fillText(String(candles.length), right, height - 9);
  ctx.textAlign = "left";

  ctx.beginPath();
  candles.forEach((candle, index) => {
    if (index === 0) ctx.moveTo(x(index), cy(candle.cushion));
    else ctx.lineTo(x(index), cy(candle.cushion));
  });
  ctx.strokeStyle = "#7cbcff";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.lineWidth = 1;
  line(cursor, priceTop, cursor, bottom, "#f5f5f7", [2, 3]);
  ctx.fillStyle = "#7cbcff";
  ctx.beginPath();
  ctx.arc(cursor, cy(candles[selected]!.cushion), 3.5, 0, Math.PI * 2);
  ctx.fill();
}
