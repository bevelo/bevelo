import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const manifest = JSON.parse(await readFile(resolve(root, "examples/experiments/compat/official/manifest.json"), "utf8"));
const base = process.env.MOTION_PREVIEW_URL ?? "http://127.0.0.1:5430";
if (manifest.count !== 153 || manifest.entries.length !== 153) throw new Error("Expected all 153 Motion examples");
await mkdir(resolve(root, ".audit"), { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
let exceptions = [];
page.on("pageerror", (error) => exceptions.push(error.message));
const rows = [];
try {
  for (const entry of manifest.entries) {
    const id = "official-" + entry.id;
    exceptions = [];
    let status = entry.dependency === undefined ? "mounted" : "dependency";
    let errorText;
    try {
      await page.goto(base + "/?official=" + encodeURIComponent(id), { waitUntil: "load", timeout: 20000 });
      await page.waitForSelector("[data-example], [data-example-error]", { timeout: 8000 });
      await page.waitForTimeout(250);
      errorText = await page.locator("[data-example-error]").allTextContents().then((items) => items.join("\n"));
      if (errorText) status = "error";
    } catch (error) {
      status = "error";
      errorText = error instanceof Error ? error.message : String(error);
    }
    const elements = await page.locator("body *").count().catch(() => 0);
    const errors = [...exceptions];
    if (errors.length > 0 && status === "mounted") status = "error";
    rows.push({ id, category: entry.category, status, error: errorText || undefined, exceptions: errors, elements, behavior: "not-checked" });
    console.log(status.padEnd(10) + id + (errorText ? " · " + errorText.split("\n")[0].slice(0, 220) : ""));
  }
} finally {
  await browser.close();
}
const summary = {
  sourceCount: manifest.count,
  mounted: rows.filter((row) => row.status === "mounted").length,
  failed: rows.filter((row) => row.status === "error").length,
  dependency: rows.filter((row) => row.status === "dependency").length,
  behaviorChecked: 0,
};
await writeFile(resolve(root, ".audit/motion-mounts.json"), JSON.stringify({ base, summary, rows }, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
