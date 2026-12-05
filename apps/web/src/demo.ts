import {
  calculateUsdcTopUp,
  replayCollateralTwin,
  replayUsdcTopUp,
  reverseStress,
  runCollateralTwin,
  type ControlledStressInputs,
  type UsdcTopUpTerms,
} from "@marginbreak/sdk";

const path = {
  kind: "bps-grid",
  axis: "sol-index",
  stepBps: 100,
  endBps: -800,
} as const;

export function controlledPortfolio(): ControlledStressInputs {
  return {
    usdcQuoteLots: 1_642_197n,
    baseLots: -33n,
    virtualQuoteLots: 169_658_323n,
    markTicks: 51_575n,
    unsettledFundingQuoteLots: -31n,
    btc: {
      tickSize: 100n,
      baseLotsDecimals: 4,
      leverageTiers: [
        {
          maxSizeBaseLots: 7_350_672n,
          maxLeverage: { value: 40n, decimals: 0 },
        },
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
}

export const controlledTerms: UsdcTopUpTerms = {
  source: "controlled",
  asset: "USDC",
  quoteDecimals: 6,
  availableQuoteLots: 200_000n,
  capQuoteLots: 100_000n,
  fixedCostQuoteLots: 500n,
  feeBps: 25,
  reserve: { value: 50_000_001n, decimals: 9 },
};

export const targets = [0n, 60_000n, 75_000n, 100_000n] as const;
export const defaultTarget = targets[1];

export interface DemoPoint {
  readonly shockBps: number;
  readonly solIndexTicks: bigint;
  readonly referenceCushion: bigint;
  readonly referenceBelowMaintenance: boolean;
  readonly twinCushion: bigint;
}

export function buildDemo() {
  const inputs = controlledPortfolio();
  const source = { kind: "controlled", inputs } as const;
  const generated = runCollateralTwin(source, path);
  if (generated.status !== "diverged")
    throw new Error("The controlled pair did not verify");
  const replay = replayCollateralTwin(generated.json);
  if (replay.status !== "diverged")
    throw new Error("The controlled replay did not verify");

  const { summary } = replay.report;
  const { firstBreach, previous } = summary.reference;
  const sol = inputs.sol;
  if (!firstBreach || !previous || !sol)
    throw new Error("The controlled boundary is unavailable");

  const points: DemoPoint[] = replay.report.grid.map(
    ([shockBps, solIndexTicks]) => {
      if (shockBps === null || solIndexTicks === null)
        throw new Error("Expected a SOL BPS grid");
      const twinCushion = BigInt(summary.twin.end.cushionQuoteLots);
      if (shockBps === 0) {
        return {
          shockBps,
          solIndexTicks: BigInt(solIndexTicks),
          referenceCushion: BigInt(summary.equalBaseline.cushionQuoteLots),
          referenceBelowMaintenance: false,
          twinCushion,
        };
      }

      const stress = reverseStress(source, { ...path, endBps: shockBps });
      if (
        "reason" in stress ||
        stress.end.solIndexTicks !== BigInt(solIndexTicks) ||
        stress.end.btcMarkTicks !== inputs.markTicks
      ) {
        throw new Error("The plotted point does not match the replay");
      }
      return {
        shockBps,
        solIndexTicks: BigInt(solIndexTicks),
        referenceCushion: stress.end.margin.maintenanceBufferQuoteLots,
        referenceBelowMaintenance: stress.end.margin.belowMaintenance,
        twinCushion,
      };
    },
  );

  return {
    inputs,
    sol,
    points,
    json: replay.json,
    firstBreach,
    previous,
    startingCushion: BigInt(summary.equalBaseline.cushionQuoteLots),
    twinContribution: BigInt(summary.addedUsdcQuoteLots),
  };
}

export function topUps(json: string, targetCushionQuoteLots: bigint) {
  const side = (leg: "reference" | "twin") => {
    const output = calculateUsdcTopUp({
      action: "usdc-top-up",
      source: { kind: "collateral-twin", reportJson: json, leg },
      terms: controlledTerms,
      targetCushionQuoteLots,
    });
    if ("reason" in output)
      throw new Error("The requested top-up is unsupported");
    const replay = replayUsdcTopUp(output.json);
    if ("reason" in replay)
      throw new Error("The top-up report could not be verified");
    return replay.report.summary;
  };
  return { reference: side("reference"), twin: side("twin") };
}
