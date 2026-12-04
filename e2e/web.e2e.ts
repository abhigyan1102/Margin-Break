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

const localOrigin = "http://127.0.0.1:4197";
const phoenix = "https://perp-api.phoenix.trade";
const slotProvider = "https://solana-rpc.publicnode.com";

const test = base.extend<{ network: Network }>({
  network: async ({ context }, use) => {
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
        (path === "/" || /^\/assets\/[\w-]+\.(js|css|png|woff2)$/.test(path))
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
          slot: network.mode === "eligible" ? 1001 : 999,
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
  const slider = page.getByRole("slider", { name: "SOL index move" });
  await expect(slider).toBeFocused();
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
  }) => {
    await page.goto("/");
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
    await input(page).fill(authority);
    await page.getByRole("button", { name: "Look up address" }).tap();
    await expect(page.locator("#eligibility-status")).toContainText(
      "Live funded SOL remains gated",
    );
    await expect(
      page.getByRole("button", { name: "Check numerical eligibility" }),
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
    "−0.0001 BTC",
    "10.000000 USDC",
    "0.00 SOL",
    "1,000",
  ]);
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
    `${authority}\nBTC position: −0.0001 BTC\nPhoenix trader slot: 1000`,
  ]);

  await page
    .getByRole("button", { name: "Check numerical eligibility" })
    .click();
  await expect(page.locator("#eligibility-status")).toContainText(
    "Numerical baseline unavailable",
  );
  await noRisk(page);
  await scanAccessibility(page);
  await prepare.click();
  await page.getByRole("slider").focus();
  await page.keyboard.press("Home");
  network.mode = null;
  await page.reload();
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
}) => {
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
    name: "Check numerical eligibility",
  });
  await check.click();
  await expect(page.locator("#risk-fields")).toContainText("+10.937500 USDC");
  const pending = holdSlot(page, network);
  await check.click();
  await pending.reached;
  await page.getByRole("button", { name: "Clear observation" }).click();
  await pending.finish();
  await expect(input(page)).toHaveValue("");
  await expect(page.locator("#observation")).toBeHidden();
  await noRisk(page);
});
