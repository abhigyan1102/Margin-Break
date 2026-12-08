import { describe, expect, it } from "vitest";
import { buildCandlePath, parseTurningPoints, paths } from "./candle-path.js";
import { buildDemo } from "./demo.js";

describe("controlled SOL candles", () => {
  const demo = buildDemo();

  it("generates repeatable OHLC bounds, reversals, and different close risk by path", () => {
    const series = buildCandlePath(demo, paths.recovery, 96, true);
    expect(buildCandlePath(demo, paths.recovery, 96, true)).toEqual(series);
    expect(series).toHaveLength(96);
    expect(series[0]?.cushion).toBe(53_920n);
    expect(series.some((sample) => sample.cushion < 0n)).toBe(true);
    expect(series.at(-1)?.cushion).toBeGreaterThan(53_920n);
    expect(
      series.every(
        (sample, index) =>
          sample.high >= sample.open &&
          sample.high >= sample.close &&
          sample.low <= sample.open &&
          sample.low <= sample.close &&
          (index === 0 || sample.open === series[index - 1]?.close),
      ),
    ).toBe(true);
    expect(
      buildCandlePath(demo, paths.sideways, 144, true).every(
        (sample) => sample.cushion > 0n,
      ),
    ).toBe(true);
  });

  it("honors custom endpoints and preserves the SDK's strict equality boundary", () => {
    const points = parseTurningPoints("0, -5.00, 0")!;
    const series = buildCandlePath(demo, points, 48, false);
    expect(points).toEqual([0, -500, 0]);
    expect(series.at(-1)?.cushion).toBe(53_920n);
    expect(series[24]?.cushion).toBe(0n);
    const down = buildCandlePath(demo, [0, -500], 48, false);
    expect(down.at(-1)?.cushion).toBe(0n);
    expect(down.every((sample) => sample.cushion >= 0n)).toBe(true);
    expect(buildCandlePath(demo, [0, -600], 48, false).at(-1)?.cushion).toBe(
      -10_720n,
    );
    for (const invalid of [
      "",
      "1, -5",
      "0, NaN",
      "0, -41",
      "0, 1.234",
      "0, 2,",
    ])
      expect(parseTurningPoints(invalid)).toBeNull();
  });
});
