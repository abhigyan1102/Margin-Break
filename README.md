# MarginBreak

MarginBreak is an SDK-first liquidation-risk analysis project for Solana perpetual accounts. Phoenix is the first data integration.

**Current scope** covers unsigned Phoenix mainnet reads for a single BTC position in the default cross-margin subaccount. The SDK also exposes a gated margin baseline for eligible USDC-only accounts and deterministic reverse stress tests. The browser app is an SDK-stage indicator. Wallet connections, transaction simulation and liquidation predictions are outside this milestone.

## Quick start

Use Node.js 22.20.0 and pnpm 10.33.0 (the versions pinned by this repository).

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm verify
pnpm dev
```

If your Node distribution does not include Corepack, install pnpm 10.33.0 separately. The development app reports its SDK stage on the page. No account, wallet, or API keys are needed.

- packages/sdk: TypeScript SDK and Phoenix snapshot adapter.
- apps/web: Vite TypeScript shell that consumes the built workspace SDK.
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

## Design rule

Risk calculations belong in the SDK, not the website. Real data, hypothetical scenarios, and unsupported inputs will be shown separately. A hypothetical liquidation threshold is not a prediction of execution.
