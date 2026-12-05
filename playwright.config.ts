import { defineConfig } from "@playwright/test";
import { env } from "node:process";

const baseURL = `http://127.0.0.1:${env.MARGINBREAK_WEB_PORT ?? 4197}`;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  reporter: "line",
  forbidOnly: true,
  use: {
    baseURL,
    channel: "chromium",
    viewport: { width: 1440, height: 920 },
    serviceWorkers: "block",
    launchOptions: {
      args: ["--disable-background-networking", "--disable-sync"],
    },
  },
  webServer: {
    command: "node scripts/serve-web.mjs",
    url: baseURL + "/",
    reuseExistingServer: false,
  },
});
