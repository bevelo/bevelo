import { defineConfig } from "playwright/test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The e2e suite's own configuration: two built apps in preview mode, plus one dev
 * server for the Fast Refresh check.
 *
 * Everything here is measured against the built apps, not against source: the
 * preview servers serve apps/docs/dist and apps/playground/dist, so the tests see
 * what a static host would serve - the prerendered HTML on a route before any
 * JavaScript, and the client render after it. The one exception is the Fast
 * Refresh test, which needs a dev server because a production build has no HMR
 * runtime; it gets its own port and does not touch the previews.
 *
 * Ports are deliberately not the apps' dev/preview defaults (5320/5321): a
 * developer often has one of those running while working, and this suite must not
 * depend on, or disturb, that server.
 */

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");

const HOST = "127.0.0.1";
const DOCS_PREVIEW_PORT = 5421;
const PLAYGROUND_PREVIEW_PORT = 5420;
const DOCS_DEV_PORT = 5422;

/** One app's preview server, started by Playwright before the tests run. */
function previewServer(packageName: string, port: number) {
  return {
    // pnpm --filter ... exec runs the workspace's own vp binary from the package,
    // with the CLI's --port winning over the one in vite.config.ts.
    command: `pnpm --filter ${packageName} exec vp preview --port ${port} --strictPort --host ${HOST}`,
    cwd: repoRoot,
    url: `http://${HOST}:${port}/`,
    reuseExistingServer: process.env.CI === undefined,
    timeout: 60_000,
  };
}

export default defineConfig({
  testDir: resolve(here, "tests"),
  // Traces and failure screenshots stay inside e2e/ (ignored by e2e/.gitignore)
  // rather than appearing at the repo root.
  outputDir: resolve(here, "test-results"),
  // One worker: the Fast Refresh test edits a source file, and the suite is small
  // enough that running files one at a time costs nothing and removes every
  // ordering question.
  workers: 1,
  fullyParallel: false,
  forbidOnly: process.env.CI !== undefined,
  retries: 0,
  reporter: [["list"]],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    headless: true,
    // The repo's other browser gate (scripts/check-browser.mjs) drives the Chrome
    // already on the machine; doing the same here means the suite needs no
    // downloaded browser and runs the engine the apps are checked against.
    channel: "chrome",
    // Wide enough for the playground's sidebar plus the sink grid; the docs also
    // lay out their table of contents and sidebar at this width.
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "docs",
      testMatch: /docs\.spec\.ts/,
      use: { baseURL: `http://${HOST}:${DOCS_PREVIEW_PORT}` },
    },
    {
      name: "playground",
      testMatch: /playground\.spec\.ts/,
      use: { baseURL: `http://${HOST}:${PLAYGROUND_PREVIEW_PORT}` },
    },
  ],
  webServer: [
    previewServer("@ui-kit/docs", DOCS_PREVIEW_PORT),
    previewServer("@ui-kit/playground", PLAYGROUND_PREVIEW_PORT),
    {
      // The Fast Refresh check: the docs app's dev server, on its own port.
      command: `pnpm --filter @ui-kit/docs exec vp dev --port ${DOCS_DEV_PORT} --strictPort --host ${HOST}`,
      cwd: repoRoot,
      url: `http://${HOST}:${DOCS_DEV_PORT}/`,
      reuseExistingServer: process.env.CI === undefined,
      timeout: 120_000,
    },
  ],
});

/** The dev server the Fast Refresh test edits sources under. */
export const docsDevUrl = `http://${HOST}:${DOCS_DEV_PORT}`;
