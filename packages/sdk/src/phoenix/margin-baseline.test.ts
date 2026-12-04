import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  calculateUsdcTopUp,
  replayUsdcTopUp,
  readPhoenixBtcMarginBaseline,
  readPhoenixBtcSnapshot,
  reverseStress,
  runCollateralTwin,
  type CollateralTwinSource,
  type PhoenixBtcMarginBaseline,
  type UsdcTopUpRequest,
  type UsdcTopUpSource,
} from "../index.js";

const authority = "11111111111111111111111111111111";
const fixtureUrl = new URL(
  "../../test-fixtures/phoenix-mainnet-observation.json",
  import.meta.url,
);

type Source =
  | "trader"
  | "closing trader"
  | "mark"
  | "market"
  | "sol"
  | "registry"
  | "twap"
  | "reference";

function controlledRead(alter?: (source: Source, body: string) => string) {
  const captures = JSON.parse(readFileSync(fixtureUrl, "utf8")) as {
    endpoint: string;
    status: number;
    body: object;
  }[];
  const endpoints = new Map<string, Source>([
    ["/v1/trader/state/<authority>", "trader"],
    ["/v1/market/BTC/mark-price", "mark"],
    ["/v1/view/exchange/market/BTC", "market"],
    ["/v1/view/market/SOL", "sol"],
    ["/v1/collateral/assets", "registry"],
    ["/v1/trader/<authority>/twap", "twap"],
    ["/", "reference"],
  ]);
  let traderReads = 0;
  return async (input: RequestInfo | URL) => {
    const endpoint = new URL(String(input)).pathname.replace(
      authority,
      "<authority>",
    );
    const capture = captures.find((row) => row.endpoint === endpoint);
    let source = endpoints.get(endpoint);
    if (!source || !capture) throw new Error("unexpected endpoint");
    let body = JSON.stringify(capture.body);
    if (source === "trader" && traderReads++ > 0) {
      source = "closing trader";
      body = body.replace('"slot":477344753', '"slot":477344755');
    }
    if (source === "twap")
      body = body.replace('"slot":477344731', '"slot":477344754');
    return new Response(alter?.(source, body) ?? body, {
      status: capture.status,
    });
  };
}

function change(source: Source, before: string, after: string) {
  return controlledRead((current, body) => {
    if (current !== source) return body;
    if (!body.includes(before))
      throw new Error(`fixture token absent: ${before}`);
    return body.replace(before, after);
  });
}

function checkedTopUp(
  baseline: PhoenixBtcMarginBaseline,
  asOfSlot = 477344757n,
): UsdcTopUpRequest {
  return {
    action: "usdc-top-up",
    source: {
      kind: "checked-baseline",
      baseline,
      asOfSlot,
      path: {
        kind: "tick-grid",
        axis: "btc-mark",
        endTicks: 51576n,
        stepTicks: 1n,
      },
    },
    terms: {
      source: "controlled",
      asset: "USDC",
      quoteDecimals: 6,
      availableQuoteLots: 100_000n,
      capQuoteLots: 100_000n,
      fixedCostQuoteLots: 0n,
      feeBps: 0,
      reserve: { value: 0n, decimals: 6 },
    },
    targetCushionQuoteLots: 0n,
  };
}

describe("margin baseline SDK entry point with controlled chronology", () => {
  it("reconciles the source integers with zero tolerance and labels ordered evidence", async () => {
    const result = await readPhoenixBtcMarginBaseline(authority, {
      fetch: controlledRead(),
    });
    expect(result).toMatchObject({
      authority,
      traderPdaIndex: 0,
      subaccountIndex: 0,
      quoteDecimals: 6,
      margin: {
        markTicks: 51575n,
        signedPositionValueQuoteLots: -170197500n,
        effectiveCollateralQuoteLots: 1621824641n,
        initialMarginQuoteLots: 4254938n,
        maintenanceMarginQuoteLots: 2127469n,
        unrealizedPnlQuoteLots: -539177n,
        unsettledFundingQuoteLots: 0n,
        belowMaintenance: false,
      },
      evidence: {
        atomic: false,
        exactParity: false,
        kind: "ordered-best-effort",
        reconciledWith: "phoenix-trader-state",
        comparisonToleranceQuoteLots: 0n,
        trader: { slot: 477344753n },
        twap: { slot: 477344754n },
        closingTrader: { slot: 477344755n },
      },
    });
  });

  it("stress-tests the original checked baseline and labels the caller-provided transport", async () => {
    const baseline = await readPhoenixBtcMarginBaseline(authority, {
      fetch: controlledRead(),
    });
    const observed = await readPhoenixBtcSnapshot(authority, {
      fetch: controlledRead(),
    });
    const path = {
      kind: "tick-grid",
      axis: "btc-mark",
      endTicks: 51576n,
      stepTicks: 1n,
    } as const;
    const result = reverseStress({ kind: "checked-baseline", baseline }, path);
    expect(result).toMatchObject({
      status: "no-crossing",
      provenance: {
        kind: "checked-baseline",
        transport: "caller-provided",
        traderSlot: 477344753n,
      },
      baseline: { margin: baseline.margin },
      end: {
        btcMarkTicks: 51576n,
        solIndexTicks: null,
        margin: { unrealizedPnlQuoteLots: -542477n },
      },
    });
    for (const copy of [
      { ...baseline },
      observed as unknown as PhoenixBtcMarginBaseline,
    ]) {
      expect(
        reverseStress({ kind: "checked-baseline", baseline: copy }, path),
      ).toMatchObject({ status: "unsupported" });
    }
    baseline.margin.markTicks = 1n;
    expect(reverseStress({ kind: "checked-baseline", baseline }, path)).toEqual(
      result,
    );
    expect(
      reverseStress(
        { kind: "checked-baseline", baseline },
        { kind: "bps-grid", axis: "sol-index", endBps: -1000, stepBps: 1000 },
      ),
    ).toMatchObject({ status: "unsupported" });
  });

  it("requires original checked evidence and freshness at the explicitly supplied top-up slot", async () => {
    const baseline = await readPhoenixBtcMarginBaseline(authority, {
      fetch: controlledRead(),
    });
    const result = calculateUsdcTopUp(checkedTopUp(baseline));
    expect(result).toMatchObject({
      status: "already-passes",
      report: {
        provenance: {
          kind: "checked-baseline",
          transport: "caller-provided",
          authority,
          asOfSlot: "477344757",
        },
      },
    });
    if ("reason" in result) throw new Error(result.reason);
    expect(replayUsdcTopUp(result.json, baseline)).toEqual({
      ...result,
      origin: "replayed",
    });
    expect(replayUsdcTopUp(result.json)).toMatchObject({
      status: "unsupported",
    });
    expect(replayUsdcTopUp(result.json, { ...baseline })).toMatchObject({
      status: "unsupported",
    });
    expect(
      calculateUsdcTopUp(checkedTopUp(baseline, 477344786n)),
    ).toMatchObject({ status: "already-passes" });
    for (const slot of [477344756n, 477344787n]) {
      expect(calculateUsdcTopUp(checkedTopUp(baseline, slot))).toMatchObject({
        status: "unsupported",
        reason: expect.stringContaining("stale or inconsistent"),
      });
    }
  });

  it("keeps an observed snapshot available when its TWAP is fresh globally but older than the trader", async () => {
    const fetcher = () =>
      change("twap", '"slot":477344754', '"slot":477344731');
    const observed = await readPhoenixBtcSnapshot(authority, {
      fetch: fetcher(),
    });
    expect(observed.evidence.reference.slot - observed.evidence.twap.slot).toBe(
      26n,
    );
    expect(observed.evidence.twap.slot).toBeLessThan(
      observed.evidence.trader.slot,
    );
    await expect(
      readPhoenixBtcMarginBaseline(authority, { fetch: fetcher() }),
    ).rejects.toMatchObject({
      code: "incoherent",
      message: expect.stringContaining("TWAP"),
    });
  });

  it("uses signed unsettled funding once and keeps accumulated funding out of effective collateral", async () => {
    const fetcher = controlledRead((source, body) => {
      if (source !== "trader" && source !== "closing trader") return body;
      return body
        .replace(
          '"unsettledFundingQuoteLots":"0"',
          '"unsettledFundingQuoteLots":"-31"',
        )
        .replace(
          '"accumulatedFundingQuoteLots":"0"',
          '"accumulatedFundingQuoteLots":"900"',
        )
        .replace(
          '"unsettledFundingOwed":{"value":0,"decimals":6,"ui":"0.000000"}',
          '"unsettledFundingOwed":{"value":-31,"decimals":6,"ui":"-0.000031"}',
        )
        .replace(
          '"accumulatedFunding":{"value":0,"decimals":6,"ui":"0.000000"}',
          '"accumulatedFunding":{"value":900,"decimals":6,"ui":"0.000900"}',
        )
        .replace(
          '"effectiveCollateral":{"value":1621824641,"decimals":6,"ui":"1621.824641"}',
          '"effectiveCollateral":{"value":1621824610,"decimals":6,"ui":"1621.824610"}',
        );
    });
    const result = await readPhoenixBtcMarginBaseline(authority, {
      fetch: fetcher,
    });
    expect(result.margin.unsettledFundingQuoteLots).toBe(-31n);
    expect(result.margin.effectiveCollateralQuoteLots).toBe(1621824610n);
  });

  it.each([
    [
      "same-slot TWAP without intra-slot ordering",
      "twap",
      '"slot":477344754',
      '"slot":477344753',
      "incoherent",
    ],
    [
      "missing TWAP evidence",
      "twap",
      '"accounts":[]',
      '"unverifiedAccounts":[]',
      "invalid-response",
    ],
    [
      "new TWAP order shape",
      "twap",
      '"accounts":[]',
      '"accounts":[{"otherOrder":{}}]',
      "invalid-response",
    ],
    [
      "active TWAP",
      "twap",
      '"accounts":[]',
      '"accounts":[{"order":{}}]',
      "unsupported-account",
    ],
    [
      "unknown standalone trigger shape",
      "trader",
      '"positions":[',
      '"triggers":[{"symbol":"BTC","futureTrigger":{}}],"positions":[',
      "unsupported-account",
    ],
    [
      "unknown order group shape",
      "trader",
      '"positions":[',
      '"orders":[{"symbol":"BTC","futureOrders":[]}],"positions":[',
      "unsupported-account",
    ],
    [
      "closing authority changed",
      "closing trader",
      authority,
      "So11111111111111111111111111111111111111112",
      "invalid-response",
    ],
    [
      "different trader PDA index",
      "closing trader",
      '"traderPdaIndex":0',
      '"traderPdaIndex":1',
      "invalid-response",
    ],
    [
      "different trader subaccount",
      "closing trader",
      '"subaccountIndex":0',
      '"subaccountIndex":1',
      "unsupported-account",
    ],
    [
      "account sequence changed",
      "closing trader",
      '"sequence":0',
      '"sequence":1',
      "incoherent",
    ],
    [
      "position sequence changed",
      "closing trader",
      '"positionSequenceNumber":"12"',
      '"positionSequenceNumber":"13"',
      "incoherent",
    ],
    [
      "account balance changed",
      "closing trader",
      '"collateral":"1622363818"',
      '"collateral":"1622363819"',
      "incoherent",
    ],
    [
      "closing slot moved backwards",
      "closing trader",
      '"slot":477344755',
      '"slot":477344752',
      "incoherent",
    ],
    [
      "market envelope ahead of closing slot",
      "market",
      '"slot":477344754',
      '"slot":477344756',
      "incoherent",
    ],
    [
      "SOL market binding does not match",
      "sol",
      '"assetId":0',
      '"assetId":9',
      "invalid-response",
    ],
    [
      "stale SOL oracle with a fresh response envelope",
      "sol",
      '"spotPrice":{"price":67.39,"slot":477344754}',
      '"spotPrice":{"price":67.39,"slot":477344724}',
      "stale",
    ],
    [
      "published BTC mark is off the tick grid",
      "mark",
      '"price":51575',
      '"price":51575.001',
      "unsupported-margin",
    ],
    [
      "mark disagrees with Phoenix position value",
      "mark",
      '"price":51575',
      '"price":51576',
      "margin-mismatch",
    ],
    [
      "unsupported report quote scale",
      "trader",
      '"value":1621824641,"decimals":6,"ui":"1621.824641"',
      '"value":1621824641,"decimals":7,"ui":"162.1824641"',
      "unsupported-margin",
    ],
  ] as const)("rejects %s", async (_case, source, before, after, code) => {
    await expect(
      readPhoenixBtcMarginBaseline(authority, {
        fetch: change(source, before, after),
      }),
    ).rejects.toMatchObject({ code });
  });

  it("leaves positive-SOL account reads available with the production numerical latch closed", async () => {
    const fetcher = () =>
      controlledRead((source, body) =>
        source === "trader" || source === "closing trader"
          ? body.replace('"balance":"0"', '"balance":"1000000000"')
          : body,
      );
    const observed = await readPhoenixBtcSnapshot(authority, {
      fetch: fetcher(),
    });
    expect(observed.account.sol.value).toBe(1000000000n);
    expect(
      calculateUsdcTopUp({
        ...checkedTopUp(observed as unknown as PhoenixBtcMarginBaseline),
        source: {
          kind: "observed",
          snapshot: observed,
        } as unknown as UsdcTopUpSource,
      }),
    ).toMatchObject({ status: "unsupported" });
    expect(
      calculateUsdcTopUp(
        checkedTopUp(observed as unknown as PhoenixBtcMarginBaseline),
      ),
    ).toMatchObject({
      status: "unsupported",
    });
    expect(
      runCollateralTwin(
        {
          kind: "observed",
          snapshot: observed,
        } as unknown as CollateralTwinSource,
        { kind: "bps-grid", axis: "sol-index", endBps: -800, stepBps: 100 },
      ),
    ).toMatchObject({ status: "unsupported" });
    await expect(
      readPhoenixBtcMarginBaseline(authority, { fetch: fetcher() }),
    ).rejects.toMatchObject({
      code: "unsupported-margin",
      message: expect.stringContaining("positive SOL"),
    });
  });
});
