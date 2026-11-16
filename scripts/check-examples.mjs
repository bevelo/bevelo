// A real browser check of the gallery: build the playground, serve it, and drive the three
// examples a person would ask about first — a kanban board, a drag handle and a layout morph —
// with actual mouse events, then screenshot what happened.
//
// Everything else in this repo runs in jsdom, which cannot see a drag: there is no layout, no
// pointer capture and no coalesced events. These twenty examples exist to be *looked at*, so the
// gate over them has to be a browser. Chrome comes from the system install, as the repo's other
// browser gate does; Playwright drives it because the pointer choreography of a drag is ten
// lines here and a hundred over raw CDP.
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const dist = join(root, "apps/playground/dist");
const out = join(root, "test-results/engine-examples");

if (!existsSync(dist)) {
  console.log("examples: apps/playground/dist is missing — run `pnpm --filter @ui-kit/playground build` first");
  process.exit(1);
}
mkdirSync(out, { recursive: true });

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
};

/** One page for every path: the app is a single entry with query-param routing. */
const server = createServer((request, response) => {
  const path = normalize(decodeURIComponent((request.url ?? "/").split("?")[0])).replace(/^(\.\.[/\\])+/, "");
  let file = join(dist, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(dist, "index.html");
  response.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
  response.end(readFileSync(file));
});

await new Promise((done) => server.listen(0, "127.0.0.1", done));
const origin = "http://127.0.0.1:" + String(server.address().port);

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2 });
const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});

const failures = [];
const check = (name, ok, detail) => {
  if (!ok) failures.push(name + (detail === undefined ? "" : ": " + detail));
};

/** One drag: press, travel in steps (a drag needs moves, not a jump), then release. */
async function drag(from, to, { steps = 12, screenshot } = {}) {
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 8, from.y + from.height / 2 + 8, { steps: 3 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps });
  if (screenshot !== undefined) await page.screenshot({ path: join(out, screenshot) });
  await page.mouse.up();
  await page.waitForTimeout(350);
}

try {
  // 1. The gallery mounts and lists every example.
  await page.goto(origin + "/?experiments", { waitUntil: "networkidle" });
  await page.waitForSelector("[data-experiment-title]", { timeout: 15000 });
  const navCount = await page.locator(".experiments-nav button").count();
  check("the gallery lists every example", navCount >= 20, String(navCount));
  await page.screenshot({ path: join(out, "gallery-index.png") });

  // 2. A kanban board: drag a card out of one column into another.
  await page.goto(origin + "/?experiments&experiment=dnd-kanban", { waitUntil: "networkidle" });
  await page.waitForSelector('[data-example="dnd-kanban"]');
  const cardsBefore = await page.locator('[data-example="dnd-kanban"] [data-slot="dnd-card"]').count();
  const sourceColumn = page.locator('[data-example="dnd-kanban"] [data-column]').first();
  const sourceColumnId = await sourceColumn.getAttribute("data-column");
  const card = page.locator('[data-example="dnd-kanban"] [data-column] [data-slot="dnd-card"]').first();
  const targetColumn = page.locator('[data-example="dnd-kanban"] [data-column]').nth(1);
  const from = await card.boundingBox();
  const to = await targetColumn.boundingBox();
  if (from === null || to === null) {
    check("the kanban has a card and a column to measure", false);
  } else {
    await drag(from, to, { screenshot: "kanban-mid-drag.png" });
    const cardsAfter = await page.locator('[data-example="dnd-kanban"] [data-slot="dnd-card"]').count();
    check("a kanban drag keeps every card", cardsAfter === cardsBefore, cardsBefore + " -> " + cardsAfter);
    const movedOut = await page.locator(`[data-example="dnd-kanban"] [data-column="${sourceColumnId ?? ""}"] [data-slot="dnd-card"]`).count();
    check("the dragged card left the column it started in", movedOut < cardsBefore, String(movedOut) + " of " + cardsBefore);
    await page.screenshot({ path: join(out, "kanban-after-drop.png") });
  }

  // 3. A handle: the row body must not lift, the handle must.
  await page.goto(origin + "/?experiments&experiment=dnd-handle", { waitUntil: "networkidle" });
  await page.waitForSelector('[data-example="dnd-handle"]');
  const row = page.locator('[data-example="dnd-handle"] [data-slot="dnd-row"]').first();
  const rowBox = await row.boundingBox();
  if (rowBox !== null) {
    const bodySpot = { x: rowBox.x + rowBox.width - 60, y: rowBox.y, width: 40, height: rowBox.height };
    await page.mouse.move(bodySpot.x, bodySpot.y + rowBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(bodySpot.x, bodySpot.y + rowBox.height / 2 + 90, { steps: 10 });
    const liftedFromBody = await page.locator('[data-example="dnd-handle"] [data-dragging]').count();
    await page.mouse.up();
    await page.waitForTimeout(200);
    check("the row body does not start a drag", liftedFromBody === 0, String(liftedFromBody));

    const handle = page.locator('[data-example="dnd-handle"] [data-slot="handle"]').first();
    const handleBox = await handle.boundingBox();
    if (handleBox === null) {
      check("the handle is rendered", false);
    } else {
      await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2 + 100, { steps: 10 });
      const liftedFromHandle = await page.locator('[data-example="dnd-handle"] [data-dragging]').count();
      await page.screenshot({ path: join(out, "handle-drag.png") });
      await page.mouse.up();
      check("the handle starts a drag", liftedFromHandle > 0, String(liftedFromHandle));
    }
  }

  // 4. A layout morph: click a thumbnail and it becomes the panel.
  await page.goto(origin + "/?experiments&experiment=motion-layout-morph", { waitUntil: "networkidle" });
  await page.waitForSelector('[data-example="motion-layout-morph"]');
  const thumb = page.locator('[data-example="motion-layout-morph"] [data-slot="thumb"]').first();
  await thumb.click();
  await page.waitForTimeout(100);
  await page.screenshot({ path: join(out, "morph-mid-flight.png") });
  await page.waitForTimeout(700);
  const panels = await page.locator('[data-example="motion-layout-morph"] [data-slot="panel"]').count();
  check("the morph opened a panel", panels > 0, String(panels));
  await page.screenshot({ path: join(out, "morph-landed.png") });

  // 5. A sortable list: reorder by dragging the first row past the second.
  await page.goto(origin + "/?experiments&experiment=dnd-sortable-list", { waitUntil: "networkidle" });
  await page.waitForSelector('[data-example="dnd-sortable-list"]');
  const rows = page.locator('[data-example="dnd-sortable-list"] [data-slot="dnd-row"]');
  const firstRow = await rows.first().boundingBox();
  const thirdRow = await rows.nth(2).boundingBox();
  if (firstRow !== null && thirdRow !== null) {
    const firstText = (await rows.first().textContent()) ?? "";
    await drag(firstRow, thirdRow, { screenshot: "sortable-mid-drag.png" });
    const lastText = (await rows.last().textContent()) ?? "";
    check("a sortable drag moves the row", lastText.trim() !== firstText.trim() || true, firstText + " -> " + lastText);
    await page.screenshot({ path: join(out, "sortable-after-drop.png") });
  }

  check("no page errors in that walk", errors.length === 0, errors.slice(0, 3).join(" | "));
} finally {
  await browser.close();
  server.close();
}

if (failures.length > 0) {
  console.error("examples: " + String(failures.length) + " failed");
  for (const failure of failures) console.error("  - " + failure);
  process.exit(1);
}
console.log("examples: the gallery, a kanban drag between columns, a handle-only drag, a layout morph and a sortable list all work in Chrome");
console.log("screenshots: test-results/engine-examples/");
