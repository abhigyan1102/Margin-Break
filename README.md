# MarginBreak

MarginBreak is an SDK-first liquidation-risk analysis project for Solana perpetual accounts. Phoenix is the first data integration.

**Current scope** covers read-only Phoenix mainnet observations for a single BTC position in the default cross-margin subaccount. The SDK exposes a gated margin baseline for eligible USDC-only accounts, deterministic reverse stress tests, a controlled Collateral Twin, and hypothetical USDC top-ups. The browser app includes the controlled workflow and public account lookup. Wallet connections, transaction simulation and liquidation predictions are outside this milestone.

## Quick start

Use Node.js 22.20.0 and pnpm 10.33.0 (the versions pinned by this repository).

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm verify
pnpm dev
```

If your Node distribution does not include Corepack, install pnpm 10.33.0 separately. The controlled browser demo runs without an account, wallet, or API keys.

- packages/sdk: TypeScript SDK and Phoenix snapshot adapter.
- apps/web: Vite TypeScript app that consumes the built workspace SDK.
- [Installed SDK guide](packages/sdk/README.md) and [controlled consumer example](packages/sdk/docs/controlled-twin.ts). Run `pnpm sdk:smoke` to pack and verify the SDK from a separate temporary project.
- [Contributing](CONTRIBUTING.md): branch, test, and review process.
- [Project status](PROJECT_STATUS.md): verified progress and upcoming gates.

## Read a Phoenix snapshot

After `pnpm --filter @marginbreak/sdk build`, import the adapter from a workspace package:

```ts
import { readPhoenixBtcSnapshot } from "@marginbreak/sdk";

const snapshot = await readPhoenixBtcSnapshot(authority);
console.log(
  snapshot.account.usdc,
  snapshot.btcMark,
  snapshot.solCollateralIndex,
);
```

Pass a public Solana authority address. The adapter uses public Phoenix REST and Solana `getSlot`, without credentials. It retains exact numeric tokens as `bigint` and scale pairs, with Phoenix's original `ui` for reported margin amounts. Use a runtime with JSON reviver source context, such as the pinned Node version.

Handle `PhoenixReadError.code` for unsupported, empty, malformed, stale or unavailable data. Each read has separate provenance. The SDK reports Phoenix's margin fields as observed and marks the combined evidence as non-atomic with exact parity unverified.

## Reconcile a margin baseline

`readPhoenixBtcMarginBaseline(authority)` is the numerical entry point. It requires a single BTC position on trader PDA 0, cross subaccount 0, with no orders or triggers. It returns quote-lot `bigint` values only after the trader, pricing and TWAP reads pass the ordering checks and the amounts match Phoenix with zero quote-lot tolerance. A positive SOL balance remains eligible for read-only observation while live numerical validation is pending.

The result's `evidence.kind` is `ordered-best-effort`. Exact arithmetic matches do not establish an atomic or on-chain state. A stale, incoherent or mismatching read throws `PhoenixReadError`. Use `readPhoenixBtcSnapshot` when you need available observations despite the stricter numerical gate.

## Run a reverse stress test

Pass the original result of `readPhoenixBtcMarginBaseline` to test BTC mark shocks. Reverse stress evaluates the historical checked inputs locally, including when the baseline came from a caller-provided test transport.

```ts
import { reverseStress } from "@marginbreak/sdk";

const result = reverseStress(
  { kind: "checked-baseline", baseline },
  { kind: "bps-grid", axis: "btc-mark", endBps: -2_000, stepBps: 100 },
);
```

Use `{ kind: "controlled", inputs }` with `ControlledStressInputs` to construct a labeled synthetic portfolio for SOL-index shocks. Shock targets use integer market ticks or BPS relative to baseline ticks. Combined tests take an explicit ordered sequence of BTC mark and SOL index ticks. Each search includes the baseline and supports up to 1,024 points.

A completed result gives the tested range, the first strict breach and prior point when available, and signed quote-lot contributions to the maintenance buffer. A breach is a result on the supplied grid. Live positive-SOL baseline eligibility remains gated. The [project status](PROJECT_STATUS.md#pr-04-reverse-stress) records a complete controlled example and its assumptions.

## Compare a controlled Collateral Twin

This example starts with 0.02 SOL and 1.642197 USDC on a controlled BTC short. The twin retains the original USDC and replaces the baseline **discounted** SOL contribution with the same number of quote lots. It shares the signed BTC entry basis, mark, funding and market configuration.

```ts
import { replayCollateralTwin, runCollateralTwin } from "@marginbreak/sdk";

const result = runCollateralTwin(
  {
    kind: "controlled",
    inputs: {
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
    },
  },
  { kind: "bps-grid", axis: "sol-index", stepBps: 100, endBps: -800 },
);

if ("json" in result) {
  const replay = replayCollateralTwin(result.json);
  if ("json" in replay) console.log(replay.report.summary, replay.origin);
}
```

Store `result.json` as supplied. The versioned report uses decimal strings for big integers and orders grid rows as `[shockBpsOrNull, solIndexTicks]` from baseline to endpoint. Replay independently regenerates the grid and summaries, checks the exact report bytes and labels accepted results `replayed`. Reformatting, reordering and contradictory fields invalidate the report.

The reference reaches equality at −500 BPS and first breaches at −600 BPS on this grid. The twin's cushion stays at 53,920 quote lots. Live funded-SOL eligibility remains gated.

## Calculate a hypothetical USDC top-up

Use the canonical Collateral Twin JSON as the source to compare the two legs on the same grid. The funding terms below are exact **controlled assumptions**. The target and all quote-lot fields are USDC at six decimals. The reserve is an explicit USDC decimal ratio.

```ts
import { calculateUsdcTopUp, replayUsdcTopUp } from "@marginbreak/sdk";

function calculateTwinTopUps(twinJson: string) {
  for (const leg of ["reference", "twin"] as const) {
    const topUp = calculateUsdcTopUp({
      action: "usdc-top-up",
      source: { kind: "collateral-twin", reportJson: twinJson, leg },
      targetCushionQuoteLots: 60_000n,
      terms: {
        source: "controlled",
        asset: "USDC",
        quoteDecimals: 6,
        availableQuoteLots: 200_000n,
        capQuoteLots: 100_000n,
        fixedCostQuoteLots: 500n,
        feeBps: 25,
        reserve: { value: 50_000_001n, decimals: 9 },
      },
    });

    if ("json" in topUp) {
      const replay = replayUsdcTopUp(topUp.json);
      if ("json" in replay) console.log(leg, replay.report.summary);
    }
  }
}
```

Equality at the target passes. Positive credit is added to quote collateral. Fees are charged against the controlled available balance, and the reserve stays available after the debit. The result distinguishes `already-passes`, `feasible`, `infeasible` and invalid or unsupported inputs. Replay records the worst grid points and the result at one quote lot below a positive minimum. The SDK treats swap, executable quote and unverified funding inputs as unsupported.

For a direct controlled source, supply the position and bounded path explicitly. For a checked source, supply the original `readPhoenixBtcMarginBaseline` result and a coherent `asOfSlot`. Checked replay also requires the SDK-issued baseline. See the [project status](PROJECT_STATUS.md#pr-06-exact-usdc-top-up) for arithmetic, provenance and the remaining live parity limits.

## Design rule

Risk calculations belong in the SDK, not the website. Real data, hypothetical scenarios, and unsupported inputs will be shown separately. A hypothetical liquidation threshold is not a prediction of execution.
