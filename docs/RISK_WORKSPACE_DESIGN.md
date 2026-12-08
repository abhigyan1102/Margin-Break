# PR 13 risk workspace review

This pass changes the frontend presentation of the existing SDK workflows. It does not change the SDK, dependencies, account eligibility, financial arithmetic or execution capabilities. It starts from PR #22's merged main `ac78ea268845cda2c7e124757f721a55c80904ed` ([passing CI](https://github.com/abhigyan1102/Margin-Break/actions/runs/47485906047)). Tracking: [issue #23](https://github.com/abhigyan1102/Margin-Break/issues/23).

## Image-first design

The requested Mac `gpt-taste` and `image-to-code` skills were read before implementation. Two separate native-generated desktop and narrow-mobile references were inspected before HTML/CSS edits. They contain controlled illustrative values only. Their visual system is warm ivory, dark ink, forest-green controls, rust for breach, a compact navigation bar, flat dividers and tabular results. The implementation uses the existing self-hosted Instrument Sans font. No additional assets, font calls, dependency or framework were introduced.

The product brief takes precedence over the skills' marketing-page defaults. There is no AIDA landing page, testimonial, third-party photograph or pinned scroll animation. The existing Vite app has three local views: Inspect account, Try a scenario and Collateral Twin. A short four-pixel panel entrance is disabled under reduced motion. The initial opacity fade was removed after the browser contrast check exposed intermediate low-contrast text.

The desktop reference's editor/results split and open result hierarchy are retained. At 1366×768 the scenario inputs and full credit result fit in the viewport. On 320px mobile the decisive outcome comes first, then editable controls, chart, details and credit. Scrolling is needed for contributors and the buffer. The chart uses its measured container dimensions so text does not stretch with the SVG. The actual model values replace the reference images' illustrative, mathematically inaccurate contributor rows and curves.

## Data and presentation

- Inspection begins without a network request. Only explicit lookup sends an address to Phoenix; the separate PublicNode slot request is address-free. The disclosures, explicit clipboard confirmation, in-memory state, reload reset and asynchronous revision guards remain.
- A reported observation is separate from a checked numerical baseline. Stale TWAP and funded SOL still block account stress. This pass performed no new mainnet lookup and establishes no new live eligibility or parity evidence.
- The independent controlled what-if starts at 4.50 USDC and +10% BTC. Entering it never imports wallet balances. Input edits hide the prior result until explicit recomputation.
- Every plotted point comes from `reverseStress` on a prefix of the same bounded one-percent path. At most 50 prefixes are evaluated, using the original source object. This adds presentation samples, not a margin formula or an interpolated crossing claim. Connecting lines are labeled as such. `calculateUsdcTopUp` still checks the complete requested path.
- Prominent cushion values round to cents using bigint display arithmetic, half away from zero. Nonzero sub-cent values display a less-than-cent indicator instead of zero. Contributors, exact six-decimal USDC and every sample's integer quote lots remain in a keyboard-operable disclosure. The chart is decorative to assistive technology; the text and exact sample list provide its information.
- Credits retain six decimals and are explicitly hypothetical. Target, assumed budget, zero modeled fees and reserve remain visible or in the position/assumptions disclosure. No transfer or protection occurred. The Collateral Twin retains its separate nonzero cost/reserve terms and strict −6% sampled crossing after −5% equality.

## Genuine verification

The local production build was served on port 4203 in fresh Chrome contexts. Tests use the existing synthetic Phoenix/RPC fixture, never a real account. Unexpected requests and WebSockets are blocked and fail the suite. Screenshot names beginning `mock-account-` are synthetic UI evidence, not mainnet observations.

| Check             | Actual result                                                                                                                                          |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Frozen install    | Passed with unchanged lockfile; initial restricted DNS attempt required the normal approved network retry                                              |
| `pnpm verify`     | Formatting, lint, typecheck, 141 tests in 10 files and production build passed                                                                         |
| `pnpm sdk:smoke`  | 38-file tarball, fresh external consumer compilation/execution and fail-closed guards passed                                                           |
| Production Chrome | Seven tests passed: laptop, 320px mobile, keyboard, reduced motion, lookup/error states, explicit copy/reload, request races and SDK-derived scenarios |
| Accessibility     | Axe WCAG A/AA checks passed on tested views; keyboard focus, slider/radio keys and disclosures exercised                                               |
| Network           | No unsolicited requests; only explicitly initiated, intercepted Phoenix/RPC reads in account tests                                                     |
| Scope             | SDK, package versions, lockfile, CI, asset allowlist and release packaging code unchanged                                                              |

| Controlled inputs                           | Sampled result                                     | Exact credit for target 0.10 USDC |
| ------------------------------------------- | -------------------------------------------------- | --------------------------------- |
| 4.50 USDC, +10% BTC, 20 USDC assumed budget | First breach at +2%; worst cushion −15.400844 USDC | 15.500844 USDC                    |
| 30.00 USDC, −5% BTC, 20 USDC assumed budget | No sampled breach; worst cushion 27.333323 USDC    | 0.000000 USDC                     |

The checked-account synthetic test retains a 12 USDC target and 1.568750 USDC credit. The stale-order synthetic test retains its reported observation but no numerical baseline or account scenario. Existing empty, unsupported, absent, offline, RPC-failure and live-funded-SOL tests remain fail closed.

Production screenshots are generated in ignored `test-results/` by the browser suite and copied for local review into `/tmp/marginbreak-pr13-evidence/`: `account-laptop.png`, `scenario-breach-laptop.png`, `scenario-no-breach-laptop.png`, `scenario-mobile.png`, `twin-mobile.png`, `mock-account-checked.png` and `mock-account-stale.png`. They are not deployed or included in release assets. Native-generated references remain in the Codex generated-image location; they are not shipped to users.

## Review limits

Chrome automation and visual inspection do not establish screen-reader usability, Safari/Firefox compatibility, a physical mobile-device result or a comprehensive accessibility audit. Live funded-SOL math and protective transaction simulation remain disabled. Independent review of the product flow and recording approval are still required. No merge, hosting, publishing, wallet action or submission is part of this PR.
