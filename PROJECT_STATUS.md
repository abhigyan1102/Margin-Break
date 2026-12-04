# MarginBreak project status

## Current milestone

PR 01: repository foundation. Local verification commands are in the README; GitHub Actions results for the open PR are the source of record for hosted CI.

- Completed PRs: none at initialization.
- Base commit: 5cd4f59 (minimal README only).
- Deployment: none.
- Mainnet data / risk modeling / transactions: not implemented.
- Founder actions: no wallet or signing actions for this milestone. Keep the repository private until the founder approves otherwise.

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

After PR 01 acceptance, obtain real Phoenix cross-margin snapshots using documented read-only routes. Retain the source slot where available and distinguish observed state from synthetic fixtures. Prove protocol parity before shipping a numerical liquidation claim. If schedule slips, protect verified calculations, the twin, repair optimization, and SDK usability ahead of cosmetic work and optional transaction simulation.
