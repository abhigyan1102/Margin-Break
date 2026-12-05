# MarginBreak TypeScript SDK

MarginBreak reads public Phoenix BTC account evidence and evaluates a bounded maintenance-margin model. The package is ESM. The verified runtime is Node.js 22.20.0 with TypeScript 5.9.3. Use NodeNext module resolution, an ESM consumer (`"type": "module"` or `.mts`), and an ES2022 or newer TypeScript target. The read adapter needs native `fetch` and `JSON.parse` reviver source context to preserve exact numeric tokens.

## Install and run

From the MarginBreak checkout, with its frozen dependencies installed, run `pnpm --filter @marginbreak/sdk pack`. The tarball is written in `packages/sdk`. In a separate empty project, use the absolute path to that tarball.

```sh
printf '%s\n' '{"name":"marginbreak-consumer","private":true,"type":"module"}' > package.json
pnpm add /absolute/path/to/marginbreak-sdk-0.0.0.tgz
pnpm add -D typescript@5.9.3
cp node_modules/@marginbreak/sdk/docs/controlled-twin.ts ./controlled-twin.ts
pnpm exec tsc --strict --target ES2022 --module NodeNext --outDir dist controlled-twin.ts
node dist/controlled-twin.js
```

Use `@marginbreak/sdk` for all runtime and type imports. The package includes generated declarations. The [controlled example](docs/controlled-twin.ts) makes no network calls. It compares a synthetic SOL reference and a hypothetical USDC twin with the same BTC short. Both start at 53,920 quote lots of cushion. The prior point is exactly zero at −500 BPS. The reference first breaches at −600 BPS and the twin stays at 53,920. With a 60,000 quote-lot target over all nine points, the hypothetical minimum credits are 92,320 for the reference and 6,080 for the twin.

## Entry points and result guards

| API                                                                  | Intended use                                                           | Handle these outcomes                                                                                                                          |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `readPhoenixBtcSnapshot(authority)`                                  | Observed public trader, collateral and market data                     | Catches belong around the call. Inspect `PhoenixReadError.code` and `.source`.                                                                 |
| `readPhoenixBtcMarginBaseline(authority)`                            | Ordered numerical check for a supported USDC-only account              | The stricter evidence gate can reject a successful snapshot. Route typed errors separately.                                                    |
| `reverseStress(source, path)`                                        | Bounded tick or BPS grid from a checked baseline or controlled inputs  | Test `"reason" in result` first. Completed states are `first-breach`, `already-below` and `no-crossing`.                                       |
| `runCollateralTwin(source, path)` and `replayCollateralTwin(json)`   | Controlled SOL reference and hypothetical USDC twin on a SOL-only path | Test `"reason" in result` before reading `report` or `json`. Accepted results can be `diverged` or `no-divergence`.                            |
| `calculateUsdcTopUp(request)` and `replayUsdcTopUp(json, baseline?)` | Hypothetical USDC credit sufficient for every point on a bounded path  | Test `"reason" in result` first. Accepted results can be `already-passes`, `feasible` or `infeasible`. Infeasible reports have a null minimum. |

`readPhoenixBtcTraderObservation(authority)` returns Phoenix-reported account values with a client read time, trader cursor and independent processed slot reference. The account and the slot must pass identity and freshness checks. The output carries `evidence.kind: "phoenix-reported"`. The observation has no TWAP, current mark or numerical eligibility evidence. Use the original result of `readPhoenixBtcMarginBaseline` for an account-derived scenario.

Order-aware reads require the default trader PDA and cross subaccount, index 0, with one BTC position and no resting orders, triggers, splines or active TWAP. The live margin baseline additionally requires zero accounted SOL and exact reconciliation of supported fields. Keep the original SDK-issued baseline object for checked scenarios. A checked stress result uses that historical evidence. A checked top-up also requires a caller-supplied `asOfSlot` within the SDK’s bounds. To replay a checked top-up, pass the matching original baseline as the second argument. Replay verifies consistency of the bytes and inputs. A report alone cannot authenticate the source or rebuild checked evidence.

Grids include the baseline and are bounded by `maxStressPoints` (1,024). Top-up terms supply controlled available balance, credit cap, fee, fixed cost and reserve. Fees and reserve conversions round up to quote lots as applicable.

## Exact values and provenance

- Positions and prices use signed base lots and integer ticks as appropriate. Keep BTC mark and SOL collateral index as separate inputs. The price conversion depends on market tick size and base-lot decimals.
- One USDC quote lot is 0.000001 USDC. Native SOL uses lamports. `FixedPoint` has `value: bigint` and `decimals: number` and represents `value / 10 ** decimals`. Phoenix-reported `PhoenixTokenAmount` also preserves its `ui` string.
- Keep exact inputs as `bigint`. Canonical Twin and top-up reports encode big integers as decimal strings. Store `result.json` verbatim for replay, including the original ordering and whitespace.
- Snapshot read times and source slots are separate. The numerical baseline’s `evidence.kind` is `ordered-best-effort`. Independent reads may differ in state. Checked historical results, controlled results, and hypothetical counterfactuals carry separate provenance. An `origin` of `replayed` refers to the canonical replay. Checked reports can contain the public authority, so review before sharing.
- A breach requires a strictly negative cushion at a supported grid point. Equality passes the top-up target, and the target applies at every point. The SOL reference and funding terms in the example are controlled. Live funded-SOL numerical results, complete live parity, transaction signing, and protective transaction simulation are unavailable.

## Optional read-only lookup

Pass an existing public Solana authority. The default transport calls public Phoenix REST and the Solana `getSlot` RPC without keys, a wallet connection, or signing. The snapshot’s Phoenix margin fields are observations. Call the separate numerical baseline only when you need that stricter workflow.

```ts
import { PhoenixReadError, readPhoenixBtcSnapshot } from "@marginbreak/sdk";

export async function inspect(authority: string) {
  try {
    const snapshot = await readPhoenixBtcSnapshot(authority);
    return {
      kind: "observed" as const,
      traderSlot: snapshot.evidence.trader.slot.toString(),
      usdcQuoteLots: snapshot.account.usdc.value.toString(),
      usdcDecimals: snapshot.account.usdc.decimals,
    };
  } catch (error) {
    if (error instanceof PhoenixReadError) {
      return {
        kind: "unavailable" as const,
        code: error.code,
        source: error.source,
      };
    }
    throw error;
  }
}
```

Treat errors such as `unsupported-account`, `stale`, `unavailable` and `incoherent` as unavailable evidence. A caller-provided `fetch` must honor the abort signal. For numerical checks the SDK records whether the transport is default or caller-provided.
