# MarginBreak

MarginBreak is an SDK-first liquidation-risk analysis project for Solana perpetual accounts. Phoenix is the intended first integration.

**Current scope: engineering foundation only.** No live Phoenix accounts, risk calculations, wallet connections, transaction simulation, or production deployment are implemented in this milestone.

## Quick start

Use Node.js 22.20.0 and pnpm 10.33.0 (the versions pinned by this repository).

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm verify
pnpm dev
```

If your Node distribution does not include Corepack, install pnpm 10.33.0 separately. The development app reports its SDK stage on the page. No account, wallet, or API keys are needed.

- packages/sdk: TypeScript SDK build and smoke tests.
- apps/web: Vite TypeScript shell that consumes the built workspace SDK.
- [Contributing](CONTRIBUTING.md): branch, test, and review process.
- [Project status](PROJECT_STATUS.md): verified progress and upcoming gates.

## Design rule

Risk calculations belong in the SDK, not the website. Real data, hypothetical scenarios, and unsupported inputs will be shown separately. A hypothetical liquidation threshold is not a prediction of execution.
