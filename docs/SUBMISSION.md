# MarginBreak Main Track submission kit

## Paste-ready copy

**MarginBreak — Same BTC short. Different collateral risk.**

A trader can be right about BTC and still lose margin cushion when the SOL backing the position falls. MarginBreak isolates that risk. In the controlled Collateral Twin demo, both accounts hold the same BTC short at a fixed BTC mark and start with +53,920 USDC quote lots of cushion. When the SOL collateral index falls 5%, the SOL reference reaches exactly zero. At 6% down, the reference has its first sampled maintenance breach at −10,720 quote lots. The hypothetical USDC twin stays at +53,920.

The browser renders values from our TypeScript SDK. Integrators can replay canonical scenario reports and check the same exact quote lots. For a cushion target of 60,000 quote lots over the tested grid, the SDK computes a hypothetical 0.092320 USDC credit for the SOL reference under the demo’s terms. Read-only observation adapters use public Phoenix trader and market data on Solana and apply a separate evidence gate to account calculations.

We built the controlled comparison, replayable SDK, and browser workflow during the hackathon. The demo covers sampled scenarios and hypothetical credits. Live funded-SOL parity and protective transaction simulation are unverified.

## Record this 1:50 cut

Record the loopback production build. The video can stand alone if a live demo is unavailable. Each row pairs the on-screen action with the spoken track.

| Time      | Show                                                                                                                                                        | Say                                                                                                                                                                                                               |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:13 | Open at the default −6%. Frame `−0.010720` and `+0.053920` with the fixed BTC mark and **Controlled scenario** and **Hypothetical** labels.                 | “Same Bitcoin short. Bitcoin hasn’t moved. Why is only one below maintenance?”                                                                                                                                    |
| 0:13–0:31 | Focus **SOL index move** and press Home. Pause at 0% with `+0.053920` on both cards.                                                                        | “MarginBreak gives both accounts the same Bitcoin short and mark. The controlled SOL reference and the hypothetical USDC twin start with the same cushion. Now I’ll move just the SOL collateral index.”          |
| 0:31–0:54 | Press Right five times. Pause at −5% and **At equality**. Press Right once. Hold on −6%, **First strict breach**, `−0.010720` and `+0.053920`.              | “At minus five percent, the SOL account is exactly at maintenance. At minus six, it has the first sampled maintenance breach. The USDC twin still has its original cushion. These are points on the tested grid.” |
| 0:54–1:15 | In **Minimum USDC top-up**, select `0.060000`. Show the reference credit `0.092320`, the fee and reserve row, and the line about one lot less.              | “For a cushion of sixty thousand quote lots at every tested point, the reference needs point zero nine two three two zero USDC in hypothetical credit. The fee and reserve assumptions are shown separately.”     |
| 1:15–1:33 | Open **Assumptions and exact units** and show the row at −600 BPS. Optionally cut to a close crop of your own actual `pnpm sdk:smoke` result after it runs. | “The SDK does the arithmetic. The browser shows its results, and a clean external consumer can replay the same exact quote-lot values from the canonical report.”                                                 |
| 1:33–1:50 | Scroll past **Wallet lookup** without entering an address. End on **Transaction preview unavailable**.                                                      | “Phoenix supplies read-only observations. A separate eligibility check governs live account calculations. This walkthrough uses controlled inputs throughout, and the top-up is a calculation only.”              |

## Recording and release checklist

- [ ] Before the internal Dec 8, 20:00 IST handoff, pin the approved recording SHA. Verify its private CI, manifest SHA and checksums via the [static release runbook](STATIC_RELEASE.md). The tested main SHA below is evidence for review. The final submitted SHA is pending.
- [ ] Use a clean browser profile and local screen recorder. Hide notifications, private tabs, credentials, and any real account identifiers. Record a complete controlled run with audio and legible numbers. Rewatch the local export to verify its length and every spoken result.
- [ ] After explicit approval, supply an accessible video or other approved link. Verify in a signed-out browser that a judge can use it. Keep the repository private. Private GitHub links in this kit serve maintainers.
- [ ] Verify the authorized portal fields, team details and final copy before the cutoff. Record the exact submitted SHA, approved link and submission receipt after authorized submission.

The public Main Track rules accept a GitHub, live demo, or video link and allow edits until submissions close. The organizer gives **Dec 8 at 4:00 p.m. ET**, which is **Dec 9, 2026 at 02:30 IST**. The internal handoff is **Dec 8, 2026 at 20:00 IST**. The video recording and URL, approved hosting URL if applicable, exact submitted SHA and receipt, and portal content and approval are pending. [Official competition rules and timeline](https://hackathons.solana.com/hackathons/perps-and-prediction-markets#rules).

## Maintainer QA and replay evidence

| Check               | Verified evidence                                                                                                                                                                                                | Limit                                                                                         |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Controlled Twin     | Both legs begin at +53,920 quote lots. At −500 BPS the SOL reference equals zero. At −600 BPS it is −10,720 and the twin is +53,920.                                                                             | First sampled breach on the bounded grid.                                                     |
| Hypothetical top-up | At the 60,000-quote-lot target the reference credit is 92,320 lots. Modeled fees bring the debit to 93,051 lots. The rounded reserve is 50,001 lots.                                                             | Controlled terms. Credit, debit and reserve are distinct.                                     |
| Exact main release  | Main `00f810294a361200df2ed475febc5136ef8731b6` passed 138 tests, the external packed-SDK replay, and five production Chrome checks. The private artifact contains the static web build, manifest and checksums. | Browser lookup uses synthetic fixtures.                                                       |
| Remaining evidence  | Read-only Phoenix observation is separate from the demo. Live funded-SOL parity, protective transaction simulation, and realized protection remain unverified.                                                   | Production deployment, npm publication, external beta and traction have no approved evidence. |

[Private main CI](https://github.com/abhigyan1102/Margin-Break/actions/runs/47449864490) · [Private SHA-bound artifact](https://github.com/abhigyan1102/Margin-Break/actions/runs/47449864490/artifacts/15901946332) · [SDK install and replay](../packages/sdk/README.md#install-and-run)

**Beta feedback ask · draft only**

> Would you try the controlled demo and tell us where the collateral comparison or top-up assumptions felt unclear? No wallet details are needed. May we quote your feedback anonymously if you approve the exact wording?
