import { expect, test as base, type Page } from "@playwright/test";
import axe from "axe-core";
import {
  authority,
  marketReads,
  otherAuthority,
  trader,
} from "./phoenix-fixture.js";

type Mode =
  | "observe"
  | "absent"
  | "empty"
  | "unsupported"
  | "stale"
  | "stale-order"
  | "service"
  | "rpc"
  | "offline"
  | "funded"
  | "eligible";
type Pause = { reached: () => void; until: Promise<void> };
interface Network {
  mode: Mode | null;
  reads: string[];
  pauseSlot?: Pause;
}

const phoenix = "https://perp-api.phoenix.trade";
const slotProvider = "https://solana-rpc.publicnode.com";

const test = base.extend<{ network: Network }>({
  network: async ({ context, baseURL: localOrigin }, use) => {
    if (!localOrigin) throw new Error("Local test origin is required");
    const network: Network = { mode: null, reads: [] };
    const blocked: string[] = [];
    let bracketReads = 0;
    await context.routeWebSocket("**/*", (socket) => {
      blocked.push("WebSocket " + socket.url());
      void socket.close();
    });
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();
      const path = url.pathname;
      if (
        url.origin === localOrigin &&
        method === "GET" &&
        !url.search &&
        (path === "/" ||
          /^\/assets\/[\w-]+\.(js|css|png|woff2)$/.test(path) ||
          /^\/assets\/collateral-study-[\w-]+\.jpg$/.test(path))
      ) {
        return route.continue();
      }
      const headers = {
        "access-control-allow-origin": localOrigin,
        "access-control-allow-headers": "content-type",
        "access-control-allow-methods": "GET, POST, OPTIONS",
      };
      const address = [authority, otherAuthority].find(
        (key) =>
          path === `/v1/trader/state/${key}` ||
          path === `/v1/trader/${key}/twap`,
      );
      const publicGet =
        url.origin === phoenix &&
        method === "GET" &&
        ((address && url.search === "?traderPdaIndex=0") ||
          (!url.search && Object.hasOwn(marketReads, path)));
      const slot = url.href === slotProvider + "/";
      const publicSlot = slot && (method === "OPTIONS" || method === "POST");
      if (!network.mode || (!publicGet && !publicSlot)) {
        blocked.push(`${method} ${url.origin}${path}`);
        return route.abort();
      }

      const sentHeaders = await request.allHeaders();
      for (const name of ["authorization", "cookie", "referer"]) {
        expect(sentHeaders[name]).toBeUndefined();
      }
      if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
      network.reads.push(slot ? "getSlot" : path);
      const json = (body: unknown, status = 200) =>
        route.fulfill({ json: body, status, headers });
      if (slot) {
        expect(request.postDataJSON()).toEqual({
          jsonrpc: "2.0",
          id: 1,
          method: "getSlot",
          params: [{ commitment: "processed" }],
        });
        const pause = network.pauseSlot;
        if (pause) {
          delete network.pauseSlot;
          pause.reached();
          await pause.until;
        }
        return json(
          network.mode === "rpc"
            ? {
                jsonrpc: "2.0",
                id: 1,
                error: { code: -32000, message: "Synthetic test outage" },
              }
            : { jsonrpc: "2.0", id: 1, result: 1003 },
        );
      }
      if (address && path.endsWith("/twap")) {
        return json({
          authority: address,
          traderPdaIndex: 0,
          slot:
            network.mode === "eligible"
              ? 1001
              : network.mode === "stale-order"
                ? 899
                : 999,
          accounts: [],
        });
      }
      if (address) {
        const mode = network.mode;
        if (mode === "absent" || mode === "service")
          return json({}, mode === "absent" ? 404 : 503);
        if (mode === "offline") return route.abort("internetdisconnected");
        const slot =
          mode === "stale"
            ? 899
            : mode === "eligible" && ++bracketReads % 2 === 0
              ? 1002
              : 1000;
        return json(trader({ address, slot, funded: mode === "funded", mode }));
      }
      return json(marketReads[path]);
    });

    await use(network);
    expect(blocked, "unexpected network attempts were blocked").toEqual([]);
  },
});

const input = (page: Page) =>
  page.getByRole("textbox", { name: "Solana public address" });

async function lookup(page: Page, address = authority) {
  await input(page).fill(address);
  await input(page).press("Enter");
}

async function noRisk(page: Page) {
  await expect(page.locator("#risk-fields")).toBeHidden();
  await expect(page.locator("#risk-fields")).toBeEmpty();
  await expect(page.locator("#account-decision")).toBeHidden();
}

async function scanAccessibility(page: Page) {
  await page.evaluate(axe.source);
  const result = await page.evaluate(async () => {
    const { violations } = await (
      window as unknown as { axe: typeof axe }
    ).axe.run({
      runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
    });
    return violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map(({ target }) => target),
    }));
  });
  expect(result).toEqual([]);
}

test("desktop keyboard, exact grid and delivery headers", async ({
  page,
  network,
}) => {
  const response = await page.goto("/");
  expect(response?.headers()).toMatchObject({
    "referrer-policy": "no-referrer",
    "x-frame-options": "DENY",
    "x-content-type-options": "nosniff",
  });
  const csp = response?.headers()["content-security-policy"];
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain(`connect-src 'self' ${phoenix} ${slotProvider};`);
  await expect(page.locator("#first-breach")).toHaveText("−6% · −0.010720");
  await expect(page.locator("#prior-point")).toHaveText("−5% · At equality");
  await expect(page.locator("#reference-topup")).toHaveText("0.092320");
  await expect(page.locator("#twin-topup")).toHaveText("0.006080");

  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to content" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(input(page)).toBeFocused();
  await page.getByRole("link", { name: "Collateral Twin" }).click();
  await expect(page.locator("#twin-title")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", { name: "Candles", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  const plot = page.getByRole("slider", {
    name: "Inspect sampled SOL cushions",
  });
  await expect(plot).toBeFocused();
  await plot.press("ArrowLeft");
  await expect(plot).toHaveAttribute("aria-valuetext", /−5%.*At equality/);
  await expect(page.locator("#plot-reference")).toHaveText("0.000000");
  await expect(page.locator("#plot-twin")).toHaveText("+0.053920");
  const plotWidth = await plot.evaluate((node) => node.clientWidth);
  await plot.hover({ position: { x: 66 + ((plotWidth - 79) * 6) / 8, y: 20 } });
  await expect(plot).toHaveAttribute(
    "aria-valuetext",
    /−6%.*Below maintenance/,
  );
  await expect(page.locator("#plot-reference")).toHaveText("−0.010720");
  await expect(page.locator("#plot-breach")).toHaveText(
    "First sampled breach: −6%",
  );
  await page.keyboard.press("Tab");
  const slider = page.getByRole("slider", { name: "SOL index move" });
  await expect(slider).toBeFocused();
  await expect(slider).toHaveValue("6");
  await page.keyboard.press("Home");
  await expect(page.locator("#reference-cushion")).toHaveText("+0.053920");
  await expect(page.locator("#twin-cushion")).toHaveText("+0.053920");
  for (let step = 0; step < 5; step++) await page.keyboard.press("ArrowRight");
  await expect(page.locator("#reference-state")).toHaveText("At equality");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#reference-cushion")).toHaveText("−0.010720");

  await page.getByRole("radio", { name: "0.060000", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(
    page.getByRole("radio", { name: "0.100000", exact: true }),
  ).toBeChecked();
  await expect(page.locator("#reference-topup")).toHaveText("Infeasible");
  await expect(page.locator("#topup-proof")).toContainText("credit cap");
  await page.getByText("Assumptions and exact units", { exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("row")).toHaveCount(10);
  await scanAccessibility(page);
  expect(network.reads).toEqual([]);
});

test.describe("320px mobile", () => {
  test.use({
    viewport: { width: 320, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  test("touch controls fit and funded SOL stays gated", async ({
    page,
    network,
  }, testInfo) => {
    await page.goto("/");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    await expect(
      page.getByRole("button", { name: "Look up address" }),
    ).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath("account-mobile.png") });
    await page.getByRole("link", { name: "Collateral Twin" }).click();
    const layout = await page.evaluate(() => ({
      width: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      prior: document.querySelector("#prior-point")!.getBoundingClientRect()
        .bottom,
      height: innerHeight,
    }));
    expect(layout.width).toBe(320);
    expect(layout.scrollWidth).toBeLessThanOrEqual(320);
    expect(layout.prior).toBeLessThanOrEqual(layout.height);
    const plot = page.getByRole("slider", {
      name: "Inspect sampled SOL cushions",
    });
    const width = await plot.evaluate((node) => node.clientWidth);
    await plot.tap({ position: { x: 53 + ((width - 66) * 5) / 8, y: 24 } });
    await expect(page.locator("#reference-state")).toHaveText("At equality");
    await expect(page.locator("#plot-reference")).toHaveText("0.000000");
    await plot.tap({ position: { x: 53 + ((width - 66) * 6) / 8, y: 24 } });
    await expect(page.locator("#reference-state")).toHaveText(
      "Below maintenance",
    );
    await expect(page.locator("#plot-reference")).toHaveText("−0.010720");
    await expect(
      page.getByRole("slider", { name: "SOL index move" }),
    ).toHaveValue("6");
    await page.screenshot({
      path: testInfo.outputPath("twin-mobile.png"),
      fullPage: true,
    });
    await page
      .getByRole("slider", { name: "SOL index move" })
      .tap({ position: { x: 4, y: 22 } });
    await expect(page.locator("#reference-cushion")).toHaveText("+0.053920");
    await page.getByRole("radio", { name: "0.000000", exact: true }).tap();
    await expect(page.locator("#reference-topup")).toHaveText("0.032320");
    await expect(
      page.getByRole("heading", { name: "Transaction preview unavailable" }),
    ).toBeVisible();
    await scanAccessibility(page);
    expect(network.reads).toEqual([]);

    network.mode = "funded";
    await page
      .getByRole("link", { name: "Inspect a Phoenix account", exact: true })
      .click();
    await input(page).fill(authority);
    await page.getByRole("button", { name: "Look up address" }).tap();
    await expect(page.locator("#eligibility-status")).toContainText(
      "Live funded SOL remains gated",
    );
    await expect(
      page.getByRole("button", { name: "Run account BTC stress" }),
    ).toBeHidden();
    await noRisk(page);
  });
});

test("invalid, missing, stale and failed lookups leave no risk output", async ({
  page,
  context,
  network,
}) => {
  await page.goto("/");
  await lookup(page, "invalid");
  await expect(page.locator("#lookup-status")).toContainText(
    "Invalid public address",
  );
  await expect(input(page)).toHaveAttribute("aria-invalid", "true");
  expect(network.reads).toEqual([]);

  const cases = [
    ["absent", "Phoenix account absent"],
    ["empty", "No open cross-margin position"],
    ["unsupported", "Account outside supported scope"],
    ["stale", "Phoenix data is stale"],
    ["service", "Phoenix service unavailable"],
    ["rpc", "Phoenix service unavailable"],
    ["offline", "You’re offline"],
  ] as const;
  for (const [mode, label] of cases) {
    await test.step(mode, async () => {
      network.mode = mode;
      network.reads.length = 0;
      await context.setOffline(mode === "offline");
      await lookup(page);
      await expect(page.locator("#lookup-status")).toContainText(label);
      await expect(page.locator("#observation")).toBeHidden();
      await noRisk(page);
      if (mode === "rpc") expect(network.reads).toContain("getSlot");
    });
  }
});

test("observation, explicit copy, failed numerical check and reload", async ({
  page,
  network,
}) => {
  const copied: string[] = [];
  await page.exposeFunction("captureCopy", (text: string) => copied.push(text));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: (
          window as unknown as { captureCopy: (text: string) => Promise<void> }
        ).captureCopy,
      },
    });
  });
  await page.goto("/");
  network.mode = "observe";
  await lookup(page);
  await expect(page.locator("#observed-fields dd")).toHaveText([
    "−1 BTC base lots",
    "10.000000 USDC",
    "0.00 SOL",
    "1,000",
    /\d{4}-\d{2}-\d{2}T/,
    "1,003",
  ]);
  await expect(page.locator("#observed-risk-fields")).toContainText(
    "10.00 USDC",
  );
  await expect(page.locator("#observed-risk-fields")).toContainText("healthy");
  await expect(page.locator("#lookup-help")).toContainText(
    "PublicNode receives an address-free slot request",
  );
  await expect(page.locator("#observation-source")).toContainText(
    "independent PublicNode slot reference",
  );
  await noRisk(page);
  const prepare = page.getByRole("button", { name: "Prepare copy" });
  await prepare.click();
  await expect(page.locator("#copy-warning")).toBeVisible();
  expect(copied).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(prepare).toBeFocused();
  await expect(page.locator("#copy-confirm")).toBeHidden();
  expect(copied).toEqual([]);
  await prepare.click();
  await page.keyboard.press("Enter");
  await expect(page.locator("#copy-status")).toHaveText(
    "Address and position copied.",
  );
  expect(copied).toEqual([
    `${authority}\nBTC position: −1 BTC base lots\nPhoenix trader slot: 1000`,
  ]);

  await page.getByRole("button", { name: "Run account BTC stress" }).click();
  await expect(page.locator("#eligibility-status")).toContainText(
    "Numerical baseline unavailable",
  );
  await noRisk(page);
  await scanAccessibility(page);
  await prepare.click();
  await page
    .getByRole("link", { name: "Collateral Twin", exact: true })
    .click();
  await page.getByRole("slider", { name: "SOL index move" }).focus();
  await page.keyboard.press("Home");
  network.mode = null;
  await page.reload();
  await page
    .getByRole("link", { name: "Inspect a Phoenix account", exact: true })
    .click();
  await expect(input(page)).toHaveValue("");
  await expect(page.locator("#observed-fields")).toBeEmpty();
  await expect(page.locator("#copy-confirm")).toBeHidden();
  await expect(page.locator("#reference-cushion")).toHaveText("−0.010720");
  expect(
    await page.evaluate(() => [
      localStorage.length,
      sessionStorage.length,
      document.cookie,
      location.search,
    ]),
  ).toEqual([0, 0, "", ""]);
});

function holdSlot(page: Page, network: Network) {
  const reached = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  network.pauseSlot = { reached: reached.resolve, until: release.promise };
  return {
    reached: reached.promise,
    finish: async () => {
      const response = page.waitForResponse(
        (current) =>
          current.url() === slotProvider + "/" &&
          current.request().method() === "POST",
      );
      release.resolve();
      await (await response).finished();
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
    },
  };
}

test("old lookup and old numerical result cannot replace newer or cleared state", async ({
  page,
  network,
}, testInfo) => {
  await page.goto("/");
  network.mode = "observe";
  const old = holdSlot(page, network);
  await lookup(page);
  await old.reached;
  await lookup(page, otherAuthority);
  await expect(page.locator("#observed-fields")).toContainText(
    "11.000000 USDC",
  );
  await old.finish();
  await expect(page.locator("#observed-fields")).toContainText(
    "11.000000 USDC",
  );

  network.mode = "eligible";
  const check = page.getByRole("button", {
    name: "Run account BTC stress",
  });
  await page
    .locator("#account-check")
    .getByLabel("Target cushion (USDC)")
    .fill("12.00");
  await check.click();
  await expect(page.locator("#risk-fields")).toContainText("+10.937500 USDC");
  const decision = page.locator("#account-decision");
  await expect(decision).toContainText(
    "No maintenance breach on the tested grid",
  );
  await decision
    .getByText("Contributors & exact units", { exact: true })
    .click();
  await expect(decision.locator(".stress-attribution")).toContainText(
    "−$0.500000",
  );
  await expect(decision.locator(".buffer-result")).toContainText(
    "1.568750 USDC",
  );
  await scanAccessibility(page);
  await page.screenshot({
    path: testInfo.outputPath("mock-account-checked.png"),
    fullPage: true,
  });
  const pending = holdSlot(page, network);
  await check.click();
  await pending.reached;
  await page.getByRole("button", { name: "Clear observation" }).click();
  await pending.finish();
  await expect(input(page)).toHaveValue("");
  await expect(page.locator("#observation")).toBeHidden();
  await noRisk(page);
});

test("fresh reported account evidence leads to a separate editable what-if when TWAP is stale", async ({
  page,
  network,
}, testInfo) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Inspect a Phoenix account",
  );
  expect(network.reads).toEqual([]);
  network.mode = "stale-order";
  await lookup(page);
  await expect(
    page.getByRole("heading", { name: "Phoenix-reported risk" }),
  ).toBeVisible();
  expect(network.reads).toEqual([`/v1/trader/state/${authority}`, "getSlot"]);
  await page.getByRole("button", { name: "Run account BTC stress" }).click();
  await expect(page.locator("#eligibility-status")).toContainText(
    "TWAP source slot is too old",
  );
  await page.screenshot({
    path: testInfo.outputPath("mock-account-stale.png"),
    fullPage: true,
  });
  await expect(page.locator("#observed-risk-fields")).toContainText(
    "10.00 USDC",
  );
  await noRisk(page);

  await page
    .getByRole("link", { name: "Open a separate hypothetical what-if" })
    .click();
  await expect(page.locator("#what-if-title")).toBeFocused();
  const output = page.locator("#what-if-decision");
  const form = page.locator("#what-if-form");
  const run = form.getByRole("button", { name: "Recompute scenario" });
  await expect(output).toBeVisible();
  const reads = network.reads.length;
  await run.click();
  await expect(output.locator(".stress-status")).toContainText(
    "First sampled maintenance breach at 2%",
  );
  await expect(output.locator(".stress-summary")).toContainText("$1.83");
  await output.getByText("Contributors & exact units", { exact: true }).click();
  await expect(output.locator(".stress-exact")).toContainText("$1.833323");
  await expect(output.locator(".stress-attribution")).toContainText(
    "Discounted BTC PnL",
  );
  await expect(output.locator(".buffer-result")).toContainText(
    "15.500844 USDC",
  );

  await form.getByLabel("Starting collateral (USDC)").fill("30.00");
  await form.getByLabel("BTC move (%)").fill("-5");
  await expect(output).toBeHidden();
  await run.click();
  await expect(output.locator(".stress-status")).toHaveText(
    "No maintenance breach on the tested grid.",
  );
  await expect(output.locator(".stress-summary")).toContainText("$27.33");
  await expect(output.locator(".stress-exact")).toContainText("$27.333323");
  await expect(output.locator(".stress-summary")).toContainText(
    "0% to −5% in 1% steps",
  );
  await expect(output.locator(".buffer-result")).toContainText("0.000000 USDC");
  await form.getByLabel("Starting collateral (USDC)").fill("1e2");
  await run.click();
  await expect(page.locator("#what-if-error")).toContainText(
    "up to six decimal places",
  );
  await expect(output).toBeHidden();
  expect(network.reads).toHaveLength(reads);
  await noRisk(page);
  await scanAccessibility(page);
});

test("risk workspace fits laptop, respects reduced motion and keeps inputs independent", async ({
  page,
  network,
}, testInfo) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "Inspect a Phoenix account", exact: true }),
  ).toBeInViewport();
  const scenario = page
    .locator("nav")
    .getByRole("link", { name: "Try a scenario", exact: true });
  await expect(scenario).toBeInViewport();
  const artwork = page.locator(".twin-feature img");
  await expect
    .poll(() => artwork.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await scanAccessibility(page);
  await page.screenshot({ path: testInfo.outputPath("account-laptop.png") });
  await page.getByRole("link", { name: "Compare SOL and USDC" }).click();
  await expect(page.locator("#twin-title")).toBeFocused();
  await scenario.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#what-if-title")).toBeFocused();
  const form = page.locator("#what-if-form");
  const output = page.locator("#what-if-decision");
  await expect(output.locator(".decision-label")).toHaveText("Breach sampled");
  await expect(output.locator(".decision-value")).toHaveText("−$15.40");
  await expect(output.locator(".buffer-result")).toContainText(
    "15.500844 USDC",
  );
  await expect(
    form.getByRole("button", { name: "Recompute scenario" }),
  ).toBeInViewport();
  await expect(output.locator(".buffer-result")).toBeInViewport({ ratio: 1 });
  expect(
    await page
      .locator('[data-workspace="what-if-title"]')
      .evaluate((node) => getComputedStyle(node).animationName),
  ).toBe("none");
  await scanAccessibility(page);
  await page.screenshot({
    path: testInfo.outputPath("scenario-breach-laptop.png"),
  });
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", { name: "Candles", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(form.getByLabel("Starting collateral (USDC)")).toBeFocused();
  const probe = output.getByRole("slider", {
    name: "Inspect sampled BTC cushion",
  });
  await expect(probe).toHaveAttribute("aria-valuenow", "2");
  await probe.press("Home");
  await expect(output.locator(".plot-readout")).toHaveText(
    "0% BTC · +1.833323 USDC · Above maintenance.",
  );
  await probe.press("ArrowRight");
  await expect(output.locator(".plot-readout")).toHaveText(
    "+1% BTC · +0.109238 USDC · Above maintenance.",
  );
  await probe.press("End");
  await expect(output.locator(".plot-readout")).toHaveText(
    "+10% BTC · −15.400844 USDC · Below maintenance.",
  );
  await expect(output.locator(".decision-value")).toHaveText("−$15.40");
  await form.getByLabel("Starting collateral (USDC)").fill("30.00");
  await form.getByLabel("BTC move (%)").fill("-5");
  await expect(output).toBeHidden();
  await form.getByRole("button", { name: "Recompute scenario" }).click();
  await expect(output.locator(".decision-label")).toHaveText(
    "No sampled breach",
  );
  await expect(output.locator(".decision-value")).toHaveText("$27.33");
  await expect(output.locator(".buffer-result")).toContainText("0.000000 USDC");
  await page.screenshot({
    path: testInfo.outputPath("scenario-no-breach-laptop.png"),
  });
  await page.setViewportSize({ width: 320, height: 812 });
  await expect(
    page.getByRole("link", { name: "Inspect a Phoenix account", exact: true }),
  ).toBeVisible();
  await expect(form.getByLabel("Starting collateral (USDC)")).toHaveValue(
    "30.00",
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await scanAccessibility(page);
  await page.screenshot({
    path: testInfo.outputPath("scenario-mobile.png"),
    fullPage: true,
  });
  expect(network.reads).toEqual([]);
});

test("simulated candles respond to sample count, shape, and custom anchors", async ({
  page,
  network,
}, testInfo) => {
  await page.goto("/#twin-title");
  const toggle = page.getByRole("button", { name: "Candles", exact: true });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  const plot = page.getByRole("slider", {
    name: "Inspect simulated SOL candles",
  });
  const pane = page.getByRole("region", { name: "Simulated SOL path" });
  const caption = pane.locator(".candle-cushions");
  await plot.press("Home");
  await expect(caption).toHaveText(
    "SOL reference +0.053920 USDC · USDC twin +0.053920 USDC",
  );
  await plot.press("End");
  await expect(plot).toHaveAttribute("aria-valuenow", "95");
  const selloff = await caption.textContent();
  await expect(caption).toContainText("SOL reference −");
  await plot.hover({ position: { x: 10, y: 42 } });
  await expect(plot).toHaveAttribute("aria-valuenow", "0");
  await pane.getByLabel("Path", { exact: true }).selectOption("sideways");
  await pane.getByLabel("Samples", { exact: true }).selectOption("144");
  await plot.press("End");
  await expect(plot).toHaveAttribute("aria-valuenow", "143");
  await expect(caption).toContainText("SOL reference +");
  expect(await caption.textContent()).not.toBe(selloff);
  await expect(page.locator("#candle-breach")).toHaveText(
    "No close below maintenance.",
  );
  await pane.getByLabel("Path", { exact: true }).selectOption("custom");
  const points = page.getByLabel("SOL moves from baseline (%)");
  await points.fill("0, -5");
  await page.getByRole("button", { name: "Apply path" }).click();
  await plot.press("End");
  await expect(caption).toHaveText(
    "SOL reference 0.000000 USDC · USDC twin +0.053920 USDC",
  );
  await expect(page.locator("#candle-point")).toContainText("At equality");
  await points.fill("0, -6");
  await page.getByRole("button", { name: "Apply path" }).click();
  await plot.press("End");
  await expect(caption).toHaveText(
    "SOL reference −0.010720 USDC · USDC twin +0.053920 USDC",
  );
  await points.fill("0, -90");
  await page.getByRole("button", { name: "Apply path" }).click();
  await expect(points).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#candle-notice")).toContainText(
    "Showing the last valid path",
  );
  await expect(caption).toContainText("−0.010720 USDC");
  await pane.getByLabel("Path", { exact: true }).selectOption("recovery");
  await pane.getByLabel("Samples", { exact: true }).selectOption("96");
  await scanAccessibility(page);
  await page.screenshot({
    path: testInfo.outputPath("candles-desktop.png"),
    fullPage: true,
    animations: "disabled",
  });
  await toggle.click();
  await expect(page.locator("#first-breach")).toHaveText("−6% · −0.010720");
  expect(network.reads).toEqual([]);
});

test.describe("320px candle probes", () => {
  test.use({
    viewport: { width: 320, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  test("simulated candles support touch probes in a narrow viewport", async ({
    page,
    network,
  }, testInfo) => {
    await page.goto("/#twin-title");
    await page.getByRole("button", { name: "Candles", exact: true }).tap();
    const plot = page.getByRole("slider", {
      name: "Inspect simulated SOL candles",
    });
    await plot.tap({ position: { x: 10, y: 42 } });
    await expect(plot).toHaveAttribute("aria-valuenow", "0");
    await expect(page.locator("#candle-cushions")).toContainText(
      "SOL reference +0.053920",
    );
    const width = await plot.evaluate((node) => node.clientWidth);
    await plot.tap({ position: { x: width - 55, y: 42 } });
    await expect(plot).toHaveAttribute("aria-valuenow", "95");
    await expect(page.locator("#candle-cushions")).toContainText(
      "SOL reference −",
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    await page.screenshot({
      path: testInfo.outputPath("candles-mobile.png"),
      fullPage: true,
      animations: "disabled",
    });
    expect(network.reads).toEqual([]);
  });
});

test("BTC candles use the applied scenario inputs and all closing cushions", async ({
  page,
  network,
}, testInfo) => {
  await page.goto("/#what-if-title");
  const form = page.locator("#what-if-form");
  const toggle = page.getByRole("button", { name: "Candles", exact: true });
  await toggle.click();
  const plot = page.getByRole("slider", {
    name: "Inspect simulated BTC candles",
  });
  const pane = page.getByRole("region", { name: "Simulated BTC path" });
  const readout = pane.locator(".candle-cushions");
  await plot.press("Home");
  await expect(readout).toHaveText("Closing cushion +1.833323 USDC");
  await plot.press("End");
  await expect(readout).toHaveText("Closing cushion −15.400844 USDC");
  const presetCredit = await pane.locator(".candle-extra").textContent();
  await pane.getByLabel("Path", { exact: true }).selectOption("custom");
  await pane.getByLabel("BTC moves from baseline (%)").fill("0, 10, 0");
  await pane.getByRole("button", { name: "Apply path" }).click();
  await pane.getByLabel("Samples", { exact: true }).selectOption("144");
  await plot.press("End");
  await expect(plot).toHaveAttribute("aria-valuenow", "143");
  await expect(readout).toHaveText("Closing cushion +1.833323 USDC");
  await expect(pane.locator(".candle-extra")).toContainText("15.500844 USDC");
  expect(await pane.locator(".candle-extra").textContent()).not.toBe(
    presetCredit,
  );

  await form.getByLabel("Assumed budget (USDC)").fill("10.00");
  await expect(pane).toBeHidden();
  await form.getByRole("button", { name: "Recompute scenario" }).click();
  await expect(pane.locator(".candle-extra")).toContainText(
    "Infeasible under assumed budget",
  );
  await form.getByLabel("Starting collateral (USDC)").fill("30");
  await form.getByRole("button", { name: "Recompute scenario" }).click();
  await expect(pane.locator(".candle-extra")).toContainText("0.000000 USDC");
  await expect(pane.locator(".candle-breach")).toHaveText(
    "No close below maintenance.",
  );
  await scanAccessibility(page);
  await page.screenshot({
    path: testInfo.outputPath("btc-candles-desktop.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 320, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await plot.press("ArrowRight");
  await expect(plot).toHaveAttribute("aria-valuenow", "1");
  await scanAccessibility(page);
  await page.screenshot({
    path: testInfo.outputPath("btc-candles-mobile.png"),
    fullPage: true,
    animations: "disabled",
  });
  await toggle.click();
  await expect(
    page.getByRole("slider", { name: "Inspect sampled BTC cushion" }),
  ).toBeVisible();
  expect(network.reads).toEqual([]);
});
