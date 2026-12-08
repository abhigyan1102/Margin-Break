import { describe, expect, it } from "vitest";
import { buildDemo, defaultTarget, topUps } from "./demo.js";
import { bps, fixed, lotCount, money, quote, tickUsd } from "./format.js";

describe("controlled demo projected from the SDK", () => {
  const demo = buildDemo();

  it("uses all verified points and preserves the equal start and strict reference crossing", () => {
    expect(demo.points).toHaveLength(9);
    expect(demo.points[0]).toMatchObject({
      shockBps: 0,
      referenceCushion: 53_920n,
      twinCushion: 53_920n,
    });
    const prior = demo.points[demo.previous.index];
    const breach = demo.points[demo.firstBreach.index];
    expect(prior).toMatchObject({ shockBps: -500, referenceCushion: 0n });
    expect(breach).toMatchObject({
      shockBps: -600,
      solIndexTicks: 6336n,
      referenceCushion: -10_720n,
    });
    expect(demo.points.every((point) => point.twinCushion === 53_920n)).toBe(
      true,
    );
  });

  it("shows replay-verified top-ups over the full grid and handles an infeasible target", () => {
    expect(topUps(demo.json, defaultTarget)).toMatchObject({
      reference: {
        minimumTopUpQuoteLots: "92320",
        reserveQuoteLots: "50001",
        worstBefore: { shockBps: -800 },
      },
      twin: { minimumTopUpQuoteLots: "6080", reserveQuoteLots: "50001" },
    });
    expect(topUps(demo.json, 100000n).reference).toMatchObject({
      status: "infeasible",
      limits: ["cap"],
    });
  });

  it("uses exact decimal presentation even above the safe Number range", () => {
    expect(quote(-10_720n, true)).toBe("−0.010720");
    expect(quote(53_920n, true)).toBe("+0.053920");
    expect(quote(0n, true)).toBe("0.000000");
    expect(quote(9_007_199_254_740_993n)).toBe("9,007,199,254.740993");
    expect(fixed(-33n, 4)).toBe("−0.0033");
    expect(lotCount(53_920n)).toBe("53,920");
    expect(bps(-600)).toBe("−6%");
    expect(bps(25)).toBe("0.25%");
    expect(tickUsd(6336n, 100n, 2)).toBe("$63.36");
  });
});

describe("display-only money rounding", () => {
  it("keeps signs and small amounts visible while exact lots remain separate", () => {
    expect(money(0n)).toBe("$0.00");
    expect(money(-1n)).toBe("−<$0.01");
    expect(money(1n)).toBe("<$0.01");
    expect(money(1_834_999n)).toBe("$1.83");
    expect(money(-1_835_000n)).toBe("−$1.84");
    expect(money(9_007_199_254_740_993n)).toBe("$9,007,199,254.74");
    expect(quote(-1n)).toBe("−0.000001");
  });
});
