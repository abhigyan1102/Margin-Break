# MarginBreak project status

## Current milestone

- PR 01 merged as [`71e19fc29f4f48e932c50897d1aeecb38a2558bf`](https://github.com/abhigyan1102/Margin-Break/commit/71e19fc29f4f48e932c50897d1aeecb38a2558bf). [Main CI passed at that SHA](https://github.com/abhigyan1102/Margin-Break/actions/runs/47316606340).
- PR 02 ([PR #4](https://github.com/abhigyan1102/Margin-Break/pull/4)) merged as [`63ae0600304898574b37efc742fd0211aa1c5fd9`](https://github.com/abhigyan1102/Margin-Break/commit/63ae0600304898574b37efc742fd0211aa1c5fd9). [Main CI passed at that SHA](https://github.com/abhigyan1102/Margin-Break/actions/runs/47321093950).
- PR 03 ([PR #6](https://github.com/abhigyan1102/Margin-Break/pull/6)) merged as [`133d09984d169f6722fc1edb8b14fd534d12f99f`](https://github.com/abhigyan1102/Margin-Break/commit/133d09984d169f6722fc1edb8b14fd534d12f99f). [Main CI passed at that SHA](https://github.com/abhigyan1102/Margin-Break/actions/runs/47330116923).
- PR 04 ([PR #8](https://github.com/abhigyan1102/Margin-Break/pull/8)) merged as [`51051c5853f42c1447b15a006a275770e206357b`](https://github.com/abhigyan1102/Margin-Break/commit/51051c5853f42c1447b15a006a275770e206357b). [Main CI passed at that SHA](https://github.com/abhigyan1102/Margin-Break/actions/runs/47341271325).
- PR 05 ([PR #10](https://github.com/abhigyan1102/Margin-Break/pull/10)) merged as [`826acc4f85b449b6254f0ab602c6f8412b916e56`](https://github.com/abhigyan1102/Margin-Break/commit/826acc4f85b449b6254f0ab602c6f8412b916e56). [Main CI passed at that SHA](https://github.com/abhigyan1102/Margin-Break/actions/runs/47380106821).
- PR 06 ([PR #12](https://github.com/abhigyan1102/Margin-Break/pull/12)) merged as [`520dce51e642bb96b3b7d178a98026b470734018`](https://github.com/abhigyan1102/Margin-Break/commit/520dce51e642bb96b3b7d178a98026b470734018). [Main CI passed at that SHA](https://github.com/abhigyan1102/Margin-Break/actions/runs/47396156864).
- PR 07 stopped at the audit. The checked testnets lacked the official Rise accounts and the fixture search found no approved no-funds LiteSVM checkpoint.
- PR 08 ([PR #14](https://github.com/abhigyan1102/Margin-Break/pull/14)) merged as [`6b2657187513088cc2632de841f445b57e242785`](https://github.com/abhigyan1102/Margin-Break/commit/6b2657187513088cc2632de841f445b57e242785). [Main CI passed at that SHA](https://github.com/abhigyan1102/Margin-Break/actions/runs/47437736476).
- PR 09 ([issue #15](https://github.com/abhigyan1102/Margin-Break/issues/15)) packages the existing SDK and adds an external-consumer smoke test for review.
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

## PR 03 numerical eligibility

`readPhoenixBtcSnapshot` reports observed data. `readPhoenixBtcMarginBaseline` opens and closes a bracket with snapshots for the same authority, trader PDA index 0 and cross subaccount 0. Both reads must hold the same account and position sequences and the same normalized inputs. The supported state has one open BTC position, USDC quote collateral, zero accounted SOL and empty orders, splines and triggers. Missing TWAP data and unrecognized standalone order or trigger shapes fail closed. The TWAP slot must be strictly after the opening trader slot and at or before the closing slot. A same-slot TWAP has no slot index and cannot establish this order. Price view envelopes and registry slots must fall within the trader bracket. The PR 02 global freshness limits still apply.

The mark must be on the BTC market tick grid and reproduce Phoenix's signed position value at the opening trader cursor. Each reconciled amount must match exactly in six-decimal quote lots. The closing read checks for changes to exposure, balances or funding inputs. The result is **ordered best effort**. Independent REST responses can come from different observations or forks, and the slot reference uses processed commitment. This integration cannot establish atomic state or exact protocol parity.

### Arithmetic and tolerances

| Term                              | Precision and order                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Position value and unrealized PnL | Multiply BTC mark ticks by market tick size and signed base lots. Add signed virtual quote lots. Retain a loss in full and round a positive PnL contribution up after applying its BPS factor.                                                                                                                                                                                 |
| Maintenance                       | Select integer leverage using the position's absolute size and the tier interpolation. Divide the absolute position value by leverage, rounding initial margin up. Then multiply by the maintenance BPS and floor.                                                                                                                                                             |
| Effective collateral and funding  | Add signed USDC quote lots, discounted PnL, signed **unsettled** funding, and discounted spot collateral if enabled. Accumulated funding is verified separately and is excluded from this sum.                                                                                                                                                                                 |
| Native SOL (controlled)           | Convert the index price to ticks using decimal half-up in the controlled arithmetic. Floor native balance times index quote lots per base lot divided by native units per base lot. Interpolate the haircut using the trader's balance and global cap, flooring the change in BPS. Floor notional times retained BPS. The public numerical path stays closed for positive SOL. |
| Maintenance buffer                | Subtract maintenance from effective collateral. Zero is equality and only a strictly negative buffer is below maintenance.                                                                                                                                                                                                                                                     |

The implementation uses raw `bigint`, rejects out-of-range quote lots and applies **zero quote lots** of reconciliation tolerance. The on-grid REST guard avoids the ambiguity seen at a controlled SOL half tick, where Rise's floating conversion helper rounded 67.395 to tick 6739 and the decimal conversion yielded 6740. The on-grid positive-SOL control at 67.40 matched official Rise exactly. Arithmetic sources are [Rise mark-price conversion](https://github.com/Ellipsis-Labs/rise-public/blob/84e95e5946aae60d4911ec509d43c1c27d5d3a62/ts/src/margin/marketParamsStore.ts#L164), [RiskView-equivalent margin computation](https://github.com/Ellipsis-Labs/rise-public/blob/84e95e5946aae60d4911ec509d43c1c27d5d3a62/ts/src/margin/compute.ts#L2031), [position margin rounding](https://github.com/Ellipsis-Labs/rise-public/blob/84e95e5946aae60d4911ec509d43c1c27d5d3a62/rust/math/src/margin_calc.rs#L158), [funding sign](https://github.com/Ellipsis-Labs/rise-public/blob/84e95e5946aae60d4911ec509d43c1c27d5d3a62/ts/src/margin/types.ts#L46) and [spot collateral arithmetic](https://github.com/Ellipsis-Labs/rise-public/blob/84e95e5946aae60d4911ec509d43c1c27d5d3a62/ts/src/margin/spotCollateral.ts#L106).

### Validation evidence

| Observation                                                                                                   | Effective collateral | Maintenance margin | Unrealized PnL | Unsettled funding |
| ------------------------------------------------------------------------------------------------------------- | -------------------: | -----------------: | -------------: | ----------------: |
| PR 02 retained mainnet inputs, calculated locally and in `@ellipsis-labs/rise@0.12.1`                         |        1,621,824,641 |          2,127,469 |       −539,177 |                 0 |
| Separate live trader-PDA view and authority snapshot, matched fields at slots 477350195:346 and 477350197:223 |        1,623,087,353 |          2,111,711 |        721,423 |                 0 |
| Controlled positive-SOL case using PR 02 BTC inputs, 1,000,000,019 lamports and a 67.40 USD index             |        1,675,744,641 |          2,127,469 |       −539,177 |                 0 |

All values in the table are quote lots. The first row matches the official enrichment at slot 477344753:246. Its TWAP slot 477344731 was still inside the global freshness window and fails PR 03 chronology. The second row used Rise-derived PDA 0/subaccount 0 and [Phoenix's separate TraderView endpoint](https://docs.phoenix.trade/api/trader/get-trader). Its authority, PDA indices, balances, signed position and notional matched across the two responses. These matching values are independent endpoint corroboration at different slots. Local arithmetic and Rise also reproduced them using 51,193 BTC ticks inferred from the matched signed notional. That inferred price provides an arithmetic check without a separate mark-price match. The third row is a controlled arithmetic cross-check with Rise, with 53,920,000 discounted SOL quote lots and no on-chain funded SOL claim. Funding was zero in the matched live data. Controlled tests cover nonzero signed funding and exclusion of accumulated funding.

Two distinct structurally supported BTC cross accounts were found in the bounded public evidence search, including the PR 02 account. Neither had positive SOL. Full baseline attempts encountered stale TWAP, chronology failure or HTTP 429. A paced retry for the first account returned trader slot 477351584, TWAP slot 477351565 and reference slot 477351590. The TWAP was within the global limit and still correctly rejected. The second candidate returned an empty position on the paced retries. The account identifiers are excluded from this report. Matching endpoints corroborate the amounts above. An independently matched, fully eligible ordered baseline and same-state Hawkeye verification remain open.

## PR 04 reverse stress

`reverseStress` accepts an original SDK-checked baseline for USDC-only BTC mark scenarios or an explicitly controlled portfolio. Baseline inputs are held internally at reconciliation, so editing displayed fields cannot alter a scenario. The result records the historical trader cursor and whether the checked read used the default or a caller-provided transport. The checked reference is scoped to the SDK instance that produced it. A copied or serialized result, an observed/display snapshot and a fabricated checked baseline fail closed.

A scenario changes only the explicitly named prices. Position size, virtual quote position, accounted balances, signed unsettled funding, tick scales, leverage tiers, risk factors and SOL haircut configuration are held at their baseline values. BTC mark drives the BTC position and SOL spot index drives native SOL collateral. Each point runs the shared position-only margin engine. Signed attribution sums the USDC quote balance, discounted SOL, discounted BTC PnL and signed unsettled funding, less maintenance margin. Values and changes from baseline are reported in raw six-decimal quote lots.

| Path             | Grid semantics                                                                                                                                                                                                                                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bps-grid`       | Shock one price by signed integer BPS relative to its baseline ticks. A positive step divides the absolute endpoint exactly. The supported endpoints are −9,999 to +10,000 BPS, excluding zero. Round the absolute target half-up to a market tick. Repeated rounded ticks still occupy their respective BPS points. |
| `tick-grid`      | Walk one price from its baseline by a positive whole tick stride to an exactly reachable, distinct endpoint.                                                                                                                                                                                                         |
| `combined-ticks` | Supply an ordered list of absolute BTC mark and SOL index tick pairs after the baseline. The SDK evaluates every point in order, including after a breach, and allows direction changes. Interpolation and generalized multidimensional surfaces are deferred.                                                       |

The path limit is 1,024 points including baseline. All evaluated prices must stay between one and the maximum signed 64-bit tick. Unreachable or malformed grids return `invalid`. Unsupported state, out-of-range calculations or a point that quantizes to zero return `unsupported`. Both failures withhold a crossing claim. Completed paths report the actual tested min/max ticks and point count, plus `already-below`, `first-breach` or `no-crossing`. A buffer of exactly zero is supported and outside the strict negative breach set. The crossing is grid-specific. It provides no continuous oracle boundary or execution estimate.

### Controlled package smoke test

The built SDK scanned 81 points using a controlled 0.1 SOL balance and 1 USDC, with BTC mark fixed at 51,575 ticks and the SOL index starting at 6,740 ticks. The SOL index was the only shock, at 100 BPS steps down to −8,000 BPS.

| Point                      | SOL index ticks | Maintenance buffer (quote lots) |
| -------------------------- | --------------: | ------------------------------: |
| Baseline                   |           6,740 |                       3,725,354 |
| Previous at −6,900 BPS     |           2,089 |                           4,554 |
| First breach at −7,000 BPS |           2,022 |                         −49,046 |

The first breach is attributable to a 3,774,400 quote-lot reduction in discounted SOL collateral. All other signed contributions were constant. The sweep uses synthetic balances and establishes no mainnet positive-SOL result. The underlying [Phoenix margin documentation](https://docs.phoenix.trade/phoenix/margin-and-risk/margin-math) and PR 03 rounding references govern the shared valuation.

## PR 05 Collateral Twin

`runCollateralTwin` takes an explicitly controlled SOL-backed reference and a bounded downside SOL-index grid. The SDK preserves the signed BTC position, the exact signed virtual-quote entry basis, BTC mark, signed unsettled funding and all margin configuration. It adds the reference's already-discounted baseline SOL contribution to the original USDC quote lots in the hypothetical twin, setting the twin's SOL balance to absent. The shared scenario engine scans both legs using the same ordered shock. The twin has no SOL contribution, so the shock leaves all its valuation inputs constant. The SDK requires integer equality for baseline effective collateral, maintenance margin and cushion. A nonrepresentable twin, missing SOL, an already-breached baseline or unsupported evidence returns an explicit failure. A comparison with no strict reference breach returns `no-divergence`.

The quote allocation is a controlled accounting counterfactual. The baseline SOL amount is already rounded by the model's native-unit and haircut floors and is added as a whole number of quote lots. Positive lamport dust can therefore add zero quote lots, while an absent or explicitly zero SOL balance cannot seed a reference. The live funded-SOL numerical gate and PR 03 order, freshness and reconciliation checks are intact. The independent QA sparse-tier regression now fails closed at input validation and has a second guard in the shared margin model. [Phoenix native SOL collateral](https://docs.phoenix.trade/sdk/native-sol-collateral)

### Recomputable controlled example

The [SDK example](README.md#compare-a-controlled-collateral-twin) uses a −33-lot BTC position, virtual quote entry basis 169,658,323, BTC mark 51,575 ticks, tick size 100, leverage 40, maintenance factor 50%, and unsettled funding of −31 quote lots. The reference has 1,642,197 USDC quote lots plus 20,000,000 lamports. The SOL price starts at 6,740 ticks with an 80% retained value. In this fixture, discounted SOL in quote lots is `floor(floor(20,000,000 × solIndexTicks × 100 / 10,000,000) × 8 / 10)`. BTC unrealized PnL is −539,177 quote lots and maintenance is `floor(ceil(170,197,500 / 40) / 2)`, or 2,127,469 quote lots.

The built package exported and replayed a 2,131-byte canonical report for nine points, from 0 to −800 BPS in 100 BPS steps. Independent integer checks reproduced the following values.

| Point                           | SOL index ticks | Reference cushion | USDC twin cushion |
| ------------------------------- | --------------: | ----------------: | ----------------: |
| Baseline                        |           6,740 |            53,920 |            53,920 |
| Prior at −500 BPS               |           6,403 |                 0 |            53,920 |
| First strict breach at −600 BPS |           6,336 |           −10,720 |            53,920 |
| End at −800 BPS                 |           6,201 |           −32,320 |            53,920 |

The reference and twin started with effective collateral of 2,181,389 and maintenance of 2,127,469 quote lots. The twin's original USDC plus the baseline SOL contribution is `1,642,197 + 1,078,400 = 2,720,597` quote lots. Only the controlled SOL reference crossed on this grid.

### Export and replay

Version 1 stores the model identifier, controlled/hypothetical provenance, assumptions, inputs, path, ordered `[shockBpsOrNull, solIndexTicks]` pairs and summary. Big integers are canonical decimal strings. Replay validates the inputs with the same SDK engine, regenerates the full report and requires exact canonical bytes. Reports with reordered rows, contradictory results, altered provenance, duplicate keys or reformatted JSON are rejected. A replay verifies arithmetic and format consistency. It does not authenticate who produced the controlled inputs or establish live or atomic parity.

## PR 06 exact USDC top-up

The target predicate is `cushion(point) >= target` for **every** point. Equality passes. The SDK records the lowest cushion and uses the earliest grid index on ties. It accepts a controlled portfolio and a bounded path, a replay-verified PR 05 leg and its existing grid, or an original SDK-checked baseline and bounded path. A checked source must include a caller-supplied `asOfSlot` at or after the original reference and closing slots, within the 64-slot state and 32-slot price limits measured from the oldest relevant sources. The calculator checks coherence against that supplied slot. It performs no network read to establish the current slot.

### Minimum and cost model

The candidate credit is `max(0, target − worstBefore)` in whole USDC quote lots. In the supported model, a quote-lot credit increases effective collateral and cushion at every point by exactly one quote lot. Positions, BTC mark and SOL index choices, SOL balances, historical funding inputs and maintenance margin come from the existing grids and model. The SDK reruns the shared model over the full grid at the candidate and one quote lot less for a positive minimum. A feasible minimum reaches the target exactly and one lot less leaves the worst point one quote lot below. Unsupported precision or arithmetic overflow fails closed.

The available balance, credit cap, fixed cost, proportional fee and reserve are explicitly controlled values. For positive credit `x`, the assumed wallet debit is `x + fixedCost + ceil(x × feeBps / 10000)`. Zero credit incurs zero costs. The USDC reserve converts upward to a whole quote lot before comparing `available − debit >= reserve`. The credit cap is inclusive. In this domain the positive-credit debit never falls as credit increases. A candidate outside the cap or wallet budget makes all larger credits infeasible. Missing, contradictory, unsupported or untrusted terms fail closed. Swaps, executable quotes and cross-asset reserve conversion are unsupported.

### Controlled replay evidence

The built SDK replayed both legs of PR 05. Both retained the same −33 BTC lots, 169,658,323 signed virtual quote lots, 51,575 BTC mark ticks and −31 unsettled funding quote lots. Nine shared SOL-index points ran from zero to −800 BPS. The target was 60,000 quote lots. Terms supplied 200,000 available quote lots, a 100,000 credit cap, a 500 fixed cost, a 25 BPS fee, and a USDC reserve of 0.050000001, which rounded up to 50,001 quote lots.

| Source                   | Worst grid point                   | Before cushion | Minimum credit | Total debit | After cushion | One lot less |
| ------------------------ | ---------------------------------- | -------------: | -------------: | ----------: | ------------: | -----------: |
| Controlled SOL reference | Index 8, −800 BPS, SOL 6,201 ticks |        −32,320 |         92,320 |      93,051 |        60,000 |       59,999 |
| Hypothetical USDC twin   | Index 0, tied across the grid      |         53,920 |          6,080 |       6,596 |        60,000 |       59,999 |

Amounts are exact six-decimal quote lots. Both after cushions kept maintenance at 2,127,469 quote lots. The compiled package generated 4,804 and 4,612 bytes of canonical JSON for the two legs and reproduced each byte-for-byte on replay. The report carries source labels, normalized inputs and costs, ordered `[shockBpsOrNull, btcMarkTicks, solIndexTicksOrNull]` rows, and the proof summaries. Checked replay requires the independently SDK-issued baseline, so an exported report cannot recreate checked evidence by itself. Controlled replay verifies arithmetic and format consistency without authenticating the wallet assumptions or establishing mainnet parity.

## PR 07 no-funds simulation audit

On 5 December 2026 IST, read-only `getMultipleAccounts` checks returned HTTP 200 and null for all six checked Rise program or configuration addresses on Solana devnet at slot 529472117 and testnet at slot 472286798. The same addresses resolved on mainnet at slot 477472708. The public LiteSVM harness uses fixture keypairs and signed setup, including deposits. The available raw SDK account fixture contains a mainnet `PerpAssetMap`. The search did not locate a preloaded, approved checkpoint for a no-funds deposit simulation. There was no PR or runtime execution, decoded post-state, or BTC-preservation evidence. The web UI reports the preview as unavailable. [Rise v0.13.0 constants](https://github.com/Ellipsis-Labs/rise-public/blob/rise-ts-v0.13.0/ts/src/core/constants.ts), [Rise LiteSVM documentation](https://docs.phoenix.trade/sdk/litesvm-testing), [Solana simulation RPC](https://solana.com/developers/docs/rpc/http/simulatetransaction).

## PR 08 web experience

The controlled flow renders the existing SDK’s canonical Collateral Twin grid and replays each hypothetical top-up. Both legs start at +0.053920 USDC with a −0.0033 BTC short and a fixed $51,575.00 BTC mark. Only the SOL reference crosses below maintenance. Its prior point at −5% is exactly zero and the first strict breach at −6% has a −0.010720 USDC cushion. At a goal of 0.060000 USDC on the full grid, the SDK returns minimum credits of 0.092320 USDC for the reference and 0.006080 USDC for the twin. Setting a 0.100000 USDC target reports the reference as infeasible under the credit cap. The UI exposes the exact quote lots, cost and reserve assumptions, and controlled provenance.

The lookup sends only the trader and TWAP address reads to Phoenix alongside public Phoenix market reads. The independent PublicNode RPC receives only an address-free processed slot request. The UI holds results in memory and requires a warning and confirmation to copy the address and position. A separate fresh SDK eligibility check is required before displaying numerical risk. The live funded-SOL gate applies. The production browser reached Phoenix and PublicNode using no keys. A genuinely empty public account returned HTTP 200 and the empty-state message. A separate previously observed candidate returned HTTP 200 on all Phoenix and slot reads, then failed the SDK freshness gate. A fresh numerical mainnet result remains unverified. [Phoenix trader state](https://docs.phoenix.trade/api/trader/get-trader-state), [PublicNode Solana RPC](https://solana.publicnode.com/).

Fresh Chrome 158.0.8127.108 sessions exercised the locally served production build at 1440×920, 768×1024, 375×812 and 320×812. The slider and prior point fit the first viewport at all four widths without horizontal overflow. Keyboard checks covered the skip link, slider endpoints and equality, the infeasible top-up radio choice, the exact-unit table, form submission and copy confirmation with Escape. The mobile checks exercised touch controls. The controlled flow made no external requests.

Separate browser fixture runs covered malformed, absent, empty, unsupported, stale, offline, HTTP 503, observed-only, incoherent, eligibility-approved and funded-SOL-gated inputs. The approved branch used an adapted redacted capture with controlled slots. The clipboard was instrumented to verify the explicit action. Eight axe WCAG 2.1 A/AA scans reported zero violations. Manual screen-reader and non-Chrome testing remain open. Frozen install, formatting, lint, typecheck, all 138 tests across 10 files, the production build and Git whitespace checks passed locally.

## PR 09 installed SDK

`pnpm pack` builds `@marginbreak/sdk` before packaging. The inspected `0.0.0` tarball held 38 files. It contained 17 compiled JavaScript and declaration pairs, the package manifest, license, [installed guide](packages/sdk/README.md), and [controlled example](packages/sdk/docs/controlled-twin.ts). Only those files were present. The packed license matches the repository license.

`pnpm sdk:smoke` installed the tarball offline in a new temporary project outside the workspace. The dependency resolved inside the temporary project's own `node_modules`. TypeScript 5.9.3 checked the public package imports and emitted ESM. Node.js 22.20.0 ran the controlled Twin and both top-up replays. It returned a 53,920 quote-lot starting cushion, equality at the prior grid point, a first reference breach at −600 BPS, and hypothetical credits of 92,320 and 6,080 quote lots. The external guard rejected a malformed authority through both read APIs before invoking transport and rejected noncanonical Twin report bytes. A second fresh project installed its own TypeScript compiler and ran the documented example from the tarball. CI runs the offline smoke after repository verification.

The SDK and web source were unchanged. These checks exercise installed-package resolution, generated types, controlled arithmetic and failure handling. Live funded-SOL numerical eligibility, complete Phoenix parity and protective simulation remain unverified. The tarball was used locally.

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

Review PR 09 independently. Mainnet validation still needs a fully eligible ordered baseline and an independent same-state Phoenix comparison. Funded-SOL numerical eligibility remains gated and transaction preview remains unavailable. The controlled top-ups use hypothetical terms.
