import { reverseStress } from "@marginbreak/sdk";
import type { buildDemo } from "./demo.js";

export const paths = {
  selloff: [0, 210, -735, -240, -1120, -680],
  recovery: [0, -230, -1050, -550, -760, 290],
  sideways: [0, 280, -225, 235, -215, 115],
} as const;

export const densities = [48, 96, 144] as const;

export function parseTurningPoints(value: string): number[] | null {
  const entries = value.split(",").map((entry) => entry.trim());
  if (
    entries.length < 2 ||
    entries.length > 12 ||
    entries.some((entry) => !/^[+-]?\d{1,2}(?:\.\d{1,2})?$/.test(entry))
  )
    return null;
  const points = entries.map((entry) => Math.round(Number(entry) * 100));
  return points[0] === 0 && points.every((point) => Math.abs(point) <= 4000)
    ? points
    : null;
}

export function priceCandles(
  origin: bigint,
  turningPoints: readonly number[],
  count: (typeof densities)[number],
  textured: boolean,
) {
  // Place every anchor on a sample, including at densities that do not divide the path evenly.
  const at = turningPoints.map((_, index) =>
    Math.round((index * (count - 1)) / (turningPoints.length - 1)),
  );
  let open = origin;
  let before = 0;
  return Array.from({ length: count }, (_, index) => {
    if (before < at.length - 2 && index > at[before + 1]!) before++;
    const fraction = (index - at[before]!) / (at[before + 1]! - at[before]!);
    const start = turningPoints[before]!;
    const end = turningPoints[before + 1]!;
    // Repeatable texture fades out at every preset turning point.
    const ripple = textured
      ? Math.sin(fraction * Math.PI) * (((index * 43) % 89) - 44)
      : 0;
    const bps = Math.round(start + (end - start) * fraction + ripple);
    const close = (origin * BigInt(10_000 + bps) + 5_000n) / 10_000n;
    const lower = open < close ? open : close;
    const upper = open > close ? open : close;
    const low = lower - BigInt(3 + ((index * 13) % 15));
    const high = upper + BigInt(3 + ((index * 11) % 15));
    const candle = { open, high, low, close };
    open = close;
    return candle;
  });
}

export function buildCandlePath(
  demo: ReturnType<typeof buildDemo>,
  turningPoints: readonly number[],
  count: (typeof densities)[number],
  textured: boolean,
) {
  const origin = demo.sol.indexTicks;
  const source = { kind: "controlled", inputs: demo.inputs } as const;
  return priceCandles(origin, turningPoints, count, textured).map((candle) => {
    const { close } = candle;
    let cushion = demo.startingCushion;
    if (close !== origin) {
      const distance = close - origin;
      const result = reverseStress(source, {
        kind: "tick-grid",
        axis: "sol-index",
        endTicks: close,
        stepTicks: distance < 0n ? -distance : distance,
      });
      if ("reason" in result)
        throw new Error("Unsupported simulated SOL price");
      cushion = result.end.margin.maintenanceBufferQuoteLots;
    }
    return { ...candle, cushion };
  });
}

export type PathCandle = ReturnType<typeof buildCandlePath>[number];
