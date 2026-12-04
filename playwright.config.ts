import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  reporter: "line",
  forbidOnly: true,
  use: {
    baseURL: "http://127.0.0.1:4197",
    channel: "chromium",
    viewport: { width: 1440, height: 920 },
    serviceWorkers: "block",
    launchOptions: {
      args: ["--disable-background-networking", "--disable-sync"],
    },
  },
  webServer: {
    command: "node scripts/serve-web.mjs",
    url: "http://127.0.0.1:4197/",
    reuseExistingServer: false,
  },
});
