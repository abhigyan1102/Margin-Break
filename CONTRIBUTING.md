# Contributing

1. Start from the latest main. Use one branch and one scoped pull request per milestone. Link the issue where available.
2. Use small Conventional Commits such as feat(sdk): add Phoenix adapter or test(engine): cover equality at maintenance margin.
3. Run pnpm install --frozen-lockfile and pnpm verify. Record test commands and results, limitations, and financial correctness and security considerations in the PR. Include screenshots for meaningful UI changes.
4. Request review. Do not merge until acceptance criteria, CI, and required approvals are satisfied.

Never commit secrets, private keys, real user data submitted with an expectation of confidentiality, or fabricated test evidence. Document fixtures as synthetic, captured mainnet, or local simulation. Keep real transaction signing and broadcasting out of development tests. Use public/mainnet reads or test environments when needed.
