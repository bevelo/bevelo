import { existsSync } from "node:fs";
import { playwright } from "@vitest/browser-playwright";
import { defaultClientConditions, defaultServerConditions, defineConfig } from "vite-plus";

const chrome = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((candidate) => existsSync(candidate));

export default defineConfig({
  resolve: { conditions: ["dev", ...defaultClientConditions] },
  ssr: { resolve: { conditions: ["dev", ...defaultServerConditions], externalConditions: ["dev"] } },
  test: {
    include: ["test-browser/**/*.test.ts", "test-browser/probe.browser.test.ts"],
    browser: {
      enabled: true,
      provider: playwright({
        launchOptions: chrome === undefined ? {} : { executablePath: chrome },
      }),
      instances: [{ browser: "chromium" }],
      headless: true,
    },
    coverage: {
      provider: "v8",
      reporter: ["json", "json-summary"],
      include: ["src/**/*.ts"],
      all: true,
      reportsDirectory: "coverage/browser",
    },
  },
});
