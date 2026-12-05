# MarginBreak

Perp traders can be right about BTC and still lose maintenance cushion when the SOL backing their position falls. A single margin number hides which input drove the change. MarginBreak gives traders a side-by-side comparison and gives integrators exact quote-lot results they can replay from the same inputs.

The controlled **Collateral Twin** holds the same −0.0033 BTC short, $51,575 BTC mark, and +53,920 quote-lot starting cushion in both legs. It moves only the SOL collateral index. One leg holds controlled SOL collateral. The hypothetical USDC twin replaces the baseline discounted SOL value with an equal number of USDC quote lots.

| SOL index move |                  Controlled SOL reference | Hypothetical USDC twin |
| -------------- | ----------------------------------------: | ---------------------: |
| 0 BPS          |                                   +53,920 |                +53,920 |
| −500 BPS (−5%) |                         0, exact equality |                +53,920 |
| −600 BPS (−6%) | −10,720, first sampled maintenance breach |                +53,920 |

One quote lot is 0.000001 USDC. At a 60,000-quote-lot target across the nine sampled points from 0% to −8%, the SOL reference needs **0.092320 USDC in hypothetical credit** under the controlled terms. The modeled debit is 0.093051 USDC including fees, with a separate 0.050001 USDC reserve after rounding. The sampled breach shows where the grid cushion first went below zero. A continuous liquidation threshold and execution are outside the model.

## Five-minute local demo

From an authorized checkout, use Node.js 22.20.0 and pnpm 10.33.0. If your Node installation includes Corepack, `corepack enable` makes the repository’s pinned pnpm available. The controlled demo needs no wallet, key, or account.

```sh
pnpm install --frozen-lockfile
pnpm build
node scripts/serve-web.mjs
```

Open [the local account workspace](http://127.0.0.1:4197/). A supported public BTC cross-margin account shows Phoenix-reported risk, signed position lots, balances and read provenance. Select **Run account BTC stress** to check fresh order and price evidence. The **separate hypothetical what-if** accepts editable USDC collateral and a BTC move and runs without wallet data.

Open [the Collateral Twin example](http://127.0.0.1:4197/#twin-title) to compare collateral assets. Focus **SOL index move**, press Home, and step right five times to reach equality. Step right once more for the first sampled breach. In **Minimum USDC top-up**, use the `0.060000` USDC target and expand **Assumptions and exact units** for the exact lot table and terms.

For an external TypeScript consumer, follow the [packed SDK install guide](packages/sdk/README.md#install-and-run) and run the [controlled example](packages/sdk/docs/controlled-twin.ts). `pnpm sdk:smoke` packs the package, installs it in a separate temporary project, and verifies the typed import and replay.

## Architecture and data provenance

```mermaid
flowchart LR
    A[Controlled BTC position and SOL index grid] --> B[TypeScript SDK exact quote-lot model]
    B --> C[Controlled SOL reference and hypothetical USDC twin]
    C --> D[Canonical Twin and top-up reports]
    D --> E[Replay verifies bytes and results]
    D --> F[Browser renders sampled cushion and credit]
    G[Public Phoenix trader, pricing and order reads] --> I[Read-only observation]
    H[Independent Solana slot reference] --> I
    I --> J[Separate SDK numerical eligibility gate]
    J --> K[Supported USDC-only ordered baseline]
```

The browser displays SDK results. Phoenix is the source of public observations, and the browser uses PublicNode for an address-free slot check. Observations keep their source slots and read times. The numerical gate requires the default cross-margin trader with one BTC position, no orders or triggers, and coherent pricing and order evidence. An eligible baseline is ordered best effort.

Live funded-SOL numerical parity and protective transaction simulation remain unverified. The demo shows modeled collateral changes and hypothetical credits. It establishes no realized protection. Public deployment, npm publication, and external beta feedback are pending.

**Maintainer evidence.** The reviewed main build passed 138 tests, clean packed-SDK consumption and five production Chrome checks. CI verified a private SHA-bound artifact. Browser lookup QA uses synthetic data. See the [project status](PROJECT_STATUS.md) and [private main CI](https://github.com/abhigyan1102/Margin-Break/actions/runs/47449864490).

See [contributing](CONTRIBUTING.md) for development and [the recording and submission kit](docs/SUBMISSION.md) for the demo walkthrough and release checklist.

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

The TypeScript SDK owns the risk calculations. The website labels read-only observations and modeled scenarios, and withholds numerical account results when the SDK gate fails.
