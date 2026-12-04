import {
  calculateUsdcTopUp,
  replayCollateralTwin,
  replayUsdcTopUp,
  runCollateralTwin,
  type ControlledStressInputs,
  type UsdcTopUpTerms,
} from "@marginbreak/sdk";

// Synthetic portfolio and funding terms. This example makes no network calls.
const inputs: ControlledStressInputs = {
  usdcQuoteLots: 1_642_197n,
  baseLots: -33n,
  virtualQuoteLots: 169_658_323n,
  markTicks: 51_575n,
  unsettledFundingQuoteLots: -31n,
  btc: {
    tickSize: 100n,
    baseLotsDecimals: 4,
    leverageTiers: [
      { maxSizeBaseLots: 7_350_672n, maxLeverage: { value: 40n, decimals: 0 } },
    ],
    maintenanceBps: 5_000,
    positivePnlBps: 10_000,
  },
  sol: {
    indexTicks: 6_740n,
    nativeBalance: 20_000_000n,
    tickSize: 100n,
    baseLotsDecimals: 2,
    maxGlobalBalance: 50_000_000_000_000n,
    minMarginDiscountBps: 2_000,
    maxMarginDiscountBps: 2_000,
  },
};

const twin = runCollateralTwin(
  { kind: "controlled", inputs },
  { kind: "bps-grid", axis: "sol-index", endBps: -800, stepBps: 100 },
);
if ("reason" in twin) throw new Error(twin.status + " — " + twin.reason);
export const twinJson = twin.json;

const replay = replayCollateralTwin(twinJson);
if ("reason" in replay) throw new Error(replay.status + " — " + replay.reason);
const {
  equalBaseline,
  reference,
  twin: counterfactual,
} = replay.report.summary;

const terms: UsdcTopUpTerms = {
  source: "controlled",
  asset: "USDC",
  quoteDecimals: 6,
  availableQuoteLots: 200_000n,
  capQuoteLots: 100_000n,
  fixedCostQuoteLots: 500n,
  feeBps: 25,
  reserve: { value: 50_000_001n, decimals: 9 },
};

const topUps = (["reference", "twin"] as const).map((leg) => {
  const result = calculateUsdcTopUp({
    action: "usdc-top-up",
    source: { kind: "collateral-twin", reportJson: twinJson, leg },
    targetCushionQuoteLots: 60_000n,
    terms,
  });
  if ("reason" in result)
    throw new Error(result.status + " — " + result.reason);

  const checked = replayUsdcTopUp(result.json);
  if ("reason" in checked)
    throw new Error(checked.status + " — " + checked.reason);
  const source = checked.report.provenance;
  if (source.kind !== "collateral-twin-replay" || source.leg !== leg) {
    throw new Error("Unexpected top-up provenance");
  }
  return {
    leg,
    origin: checked.origin,
    source: source.evidence,
    status: checked.status,
    minimumTopUpQuoteLots: checked.report.summary.minimumTopUpQuoteLots,
  };
});

console.log(
  JSON.stringify({
    origin: replay.origin,
    status: replay.status,
    source: replay.report.provenance,
    startingCushionQuoteLots: equalBaseline.cushionQuoteLots,
    referenceFirstBreachBps: reference.firstBreach?.shockBps ?? null,
    referencePreviousCushionQuoteLots:
      reference.previous?.cushionQuoteLots ?? null,
    twinFinalCushionQuoteLots: counterfactual.end.cushionQuoteLots,
    topUps,
  }),
);
