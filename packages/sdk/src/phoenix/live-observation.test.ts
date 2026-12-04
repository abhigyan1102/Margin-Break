import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { readPhoenixBtcSnapshot } from "../index.js";

const redactedAuthority = "11111111111111111111111111111111";

interface CapturedResponse {
  endpoint: string;
  status: number;
  startedAtMs: number;
  readAtMs: number;
  originalBodySha256: string;
}

describe("recorded public mainnet observation from 2026-12-04", () => {
  it("replays the redacted responses and reconciles observed inputs", async () => {
    const fixture = readFileSync(
      new URL(
        "../../test-fixtures/phoenix-mainnet-observation.json",
        import.meta.url,
      ),
      "utf8",
    );
    const responses = JSON.parse(
      fixture,
      (_key, value: unknown, context?: { source?: string }) => {
        if (typeof value === "number" && context?.source !== undefined)
          return JSON.rawJSON(context.source);
        return value;
      },
    ) as (Omit<CapturedResponse, "status"> & {
      status: unknown;
      body: unknown;
    })[];
    const visited = new Set<string>();
    const snapshot = await readPhoenixBtcSnapshot(redactedAuthority, {
      async fetch(input) {
        const endpoint = new URL(String(input)).pathname.replace(
          redactedAuthority,
          "<authority>",
        );
        const response = responses.find((row) => row.endpoint === endpoint);
        if (!response) throw new Error("no captured response");
        visited.add(endpoint);
        return new Response(JSON.stringify(response.body), {
          status: Number(JSON.stringify(response.status)),
        });
      },
    });

    expect(visited.size).toBe(7);
    expect(snapshot.account.usdc).toEqual({ value: 1622363818n, decimals: 6 });
    expect(snapshot.account.sol).toEqual({
      value: 0n,
      decimals: 9,
      maxBalance: 1000000000000n,
    });
    expect(snapshot.account.position).toMatchObject({
      baseLots: -33n,
      virtualQuoteLots: 169658323n,
      entryPriceTicks: 51411n,
      unsettledFundingQuoteLots: 0n,
      accumulatedFundingQuoteLots: 0n,
    });
    expect(snapshot.account.pendingEscrowRequests).toBe(2);
    expect(snapshot.account.phoenixMargin.effectiveCollateral).toEqual({
      value: 1621824641n,
      decimals: 6,
      ui: "1621.824641",
    });
    expect(snapshot.btcMarket).toMatchObject({
      tickSize: 100n,
      baseLotsDecimals: 4,
      riskFactorsBps: { maintenance: 5000 },
      stats: {
        slot: 477344754n,
        slotIndex: 235,
        cumulativeFundingRate: 75424n,
      },
    });
    expect(snapshot.btcMark).toMatchObject({
      slot: 477344754n,
      usd: { value: 515750n, decimals: 1 },
    });
    expect(snapshot.solCollateralIndex).toMatchObject({
      kind: "phoenix-spot-index",
      slot: 477344754n,
      usd: { value: 6739n, decimals: 2 },
    });
    expect(snapshot.collateralRegistry.sol).toMatchObject({
      assetIndex: 4294901760,
      perpAssetIndex: 0,
      minMarginDiscountBps: 2000,
    });
    expect(snapshot.evidence).toMatchObject({
      atomic: false,
      exactParity: false,
      trader: { slot: 477344753n, slotIndex: 246 },
      twap: { slot: 477344731n },
      reference: { slot: 477344757n },
    });
  });
});
