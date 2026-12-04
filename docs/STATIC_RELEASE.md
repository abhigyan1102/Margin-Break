# Static web release runbook

## Build and verify

Use the reviewed commit in a clean checkout with Node.js 22.20.0 and pnpm 10.33.0. The pack command refuses an existing output path before building. If `release-candidate/` already exists, pass a new path outside the checkout with an existing parent to `pnpm release:pack`. Use that path in the checksum, browser and serve commands.

```sh
pnpm install --frozen-lockfile
pnpm verify
pnpm sdk:smoke
pnpm exec playwright install chromium
pnpm release:pack
(cd release-candidate && shasum -a 256 -c SHA256SUMS)
MARGINBREAK_WEB_ROOT=release-candidate/web pnpm exec playwright test
```

Use `sha256sum -c SHA256SUMS` on Linux. `manifest.json` records the checkout SHA, Node version, sorted asset paths, sizes and digests. Compare the SHA to the reviewed Git commit and verify the checksums before serving. CI tests the packaged copy and attaches it to successful same-repository PR and `main` push runs in the private GitHub repository for seven days. The artifact contains `web/`, `manifest.json` and `SHA256SUMS`.

For a separate local inspection, run `node scripts/serve-web.mjs release-candidate/web` and open `http://127.0.0.1:4197/`. Stop the server before starting Playwright, which starts its own fresh loopback server. The server applies the artifact’s static headers and accepts only GET and HEAD.

## Approved hosting and rollback

Public hosting is unapproved and unverified. Once a static host and URL are approved, publish only `web/` from the verified artifact as the site root. A compatible host must apply `web/_headers` to static responses or configure the same four response headers explicitly. The file uses the documented wildcard format shared by Cloudflare Pages and Netlify. Keep the client assets associated with their exact HTML build. [Cloudflare Pages headers](https://developers.cloudflare.com/pages/configuration/headers/), [Netlify headers](https://docs.netlify.com/manage/routing/headers/).

Check the approved origin over HTTPS before directing anyone to it. Confirm the full CSP, including `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` and `X-Content-Type-Options: nosniff`. Check the controlled demo and the exact files loaded by the page. Hosting headers, CDN caching and public endpoint behavior require a separate host verification. The browser fixture suite covers lookup failure modes without using public account data.

For rollback, restore the previous approved, checksummed artifact as one version and compare its manifest SHA to the last working release. If the host caches HTML, invalidate that HTML so it references assets from the restored build. Recheck headers and the controlled workflow on the approved origin. Retain access to the previous candidate through the rollback window because CI artifact retention is seven days.
