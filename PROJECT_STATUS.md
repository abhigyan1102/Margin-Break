# MarginBreak project status

## Current milestone

- PR 01 merged as [`71e19fc29f4f48e932c50897d1aeecb38a2558bf`](https://github.com/abhigyan1102/Margin-Break/commit/71e19fc29f4f48e932c50897d1aeecb38a2558bf). [Main CI passed at that SHA](https://github.com/abhigyan1102/Margin-Break/actions/runs/47316606340).
- PR 02 ([issue #3](https://github.com/abhigyan1102/Margin-Break/issues/3)) implements unsigned Phoenix reads in `@marginbreak/sdk` and is ready for review. A live BTC cross-margin observation passed the adapter's scope, schema and freshness checks.
- Deployment and transaction flows are outside this milestone. Keep the repository private until the founder approves otherwise.

## PR 02 evidence

The built SDK read Phoenix mainnet on **4 December 2026, 16:14:22–16:14:23 IST**. It accepted one open BTC short in trader PDA index 0, cross subaccount 0, with no orders, splines, triggers or active TWAP. The account reported 1,622.363818 USDC and an explicit zero SOL balance. The reported effective collateral was 1,621.824641 quote units. Those are source observations. The snapshot also reported two pending escrow requests, which are counted separately from accounted balances.

| Input                                    | Source evidence                                                                                                                                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Trader state and Phoenix-reported margin | Slot 477344753, slot index 246. BTC size −33 lots, entry 51,411 ticks, virtual quote position 169,658,323 quote lots.                                                                                        |
| BTC market parameters                    | The market response carried an embedded stats snapshot at slot 477344754, slot index 235. Tick size 100, base-lot decimals 4, maintenance factor 5,000 bps. The configuration itself has a client read time. |
| BTC mark                                 | 51,575 USD at source slot 477344754.                                                                                                                                                                         |
| SOL collateral index                     | 67.39 USD from `market.spotPrice` on the SOL market view, source slot 477344754. The registry binds native SOL to that pricing market.                                                                       |
| Collateral registry and TWAP             | Registry slot 477344754. TWAP slot 477344731 with no active order. Two preceding attempts rejected stale TWAP responses.                                                                                     |
| Independent freshness reference          | Solana processed slot 477344757, sampled after the Phoenix reads.                                                                                                                                            |

The [recorded replay inputs](packages/sdk/test-fixtures/phoenix-mainnet-observation.json) retain the response fields used by the adapter, the original response body digests and client read times. The authority is replaced by a placeholder. Escrow rows preserve only the observed count, and unrelated metadata and SOL order book data are omitted. The replay checks normalization against recorded fields independently of the synthetic test suite.

Three additional live reads on the same run exercised rejection paths. At slots 477344756–477344758, the adapter rejected a multi-position cross account, an account with isolated BTC and a public address returning an empty state. The negative account identifiers are excluded from this record. Synthetic tests cover HTTP absence, precision and outage cases, plus positive SOL balance parsing. Live positive SOL-backed account coverage remains open.

The read path follows the official [trader state](https://docs.phoenix.trade/api/trader/get-trader-state), [TWAP](https://docs.phoenix.trade/api/trader/get-trader-twap-orders), [market parameters](https://docs.phoenix.trade/api/exchange/get-market), [mark price](https://docs.phoenix.trade/api/exchange/get-mark-price), [collateral registry](https://docs.phoenix.trade/api/exchange/get-collateral-assets) and [Rise market-view route](https://github.com/Ellipsis-Labs/rise-public/blob/84e95e5946aae60d4911ec509d43c1c27d5d3a62/rust/api/src/routes/markets.rs#L26-L32). Phoenix documents the [SOL collateral index input](https://docs.phoenix.trade/sdk/native-sol-collateral). The adapter checks source slots against [Solana `getSlot`](https://solana.com/docs/rpc/http/getslot) within 32 slots for price updates and 64 slots for state and response envelopes, with up to 8 slots of RPC lag tolerance. A missing SOL `spotPrice` fails closed.

## Milestones (IST)

| Target | PRs                                                        | Evidence required                                                          |
| ------ | ---------------------------------------------------------- | -------------------------------------------------------------------------- |
| Dec 4  | 01 foundation, 02 Phoenix data, 03 margin engine           | Clean CI, genuine snapshots and baseline reconciliation                    |
| Dec 5  | 04 reverse stress, 05 Collateral Twin, 06 repair optimizer | Deterministic SDK results, testable explanations and repair feasibility    |
| Dec 6  | 07 simulation, 08 web, 09 SDK experience                   | End-to-end workflow and independent SDK installation; no broadcast         |
| Dec 7  | 10 production readiness                                    | Release candidate, QA evidence, tester feedback with consent               |
| Dec 8  | 11 submission                                              | Freeze at 10:00, internal submission by 20:00, verify exact release commit |

Official deadline: Dec 9, 2026 at 02:30 IST. [Official rules](https://hackathons.solana.com/hackathons/perps-and-prediction-markets#rules)

## Critical gate and next assignment

Review PR 02 before starting PR 03. The recorded inputs come from independent reads, with no guarantee that their values were applied at the trader snapshot slot. Exact protocol parity remains blocked pending verifiable slot-aligned inputs and separate calculation validation. Before shipping a SOL-backed liquidation claim, obtain a qualifying account with positive accounted SOL and reconcile the ordered inputs and results against authoritative Phoenix evidence. Protect verified calculations, the twin, repair optimization and SDK usability ahead of cosmetic work and optional transaction simulation if the schedule slips.
