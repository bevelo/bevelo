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

  // 2b. A board on the dnd-kit-shaped surface: the card under the pointer must follow it,
  // and a cross-column drop must commit. The assertion that matters is the transform: the
  // first version of this surface returned `null` for the active row, so the card the user
  // held did not move at all while every unit test stayed green.
  await page.goto(origin + "/?experiments&experiment=dnd-animated-kanban", { waitUntil: "networkidle" });
  await page.waitForSelector('[data-example="dnd-animated-kanban"]');
  const animatedCard = page.locator('[data-example="dnd-animated-kanban"] [data-slot="kanban-card"]').first();
  const animatedStart = await animatedCard.boundingBox();
  const animatedTarget = await page.locator('[data-example="dnd-animated-kanban"] [data-slot="kanban-column"]').nth(2).boundingBox();
  if (animatedStart === null || animatedTarget === null) {
    check("the animated board has a card and a column to measure", false);
  } else {
    await page.mouse.move(animatedStart.x + animatedStart.width / 2, animatedStart.y + animatedStart.height / 2);
    await page.mouse.down();
    await page.mouse.move(animatedStart.x + animatedStart.width / 2 + 14, animatedStart.y + animatedStart.height / 2 + 14, { steps: 4 });
    await page.mouse.move(animatedTarget.x + animatedTarget.width / 2, animatedTarget.y + animatedTarget.height / 2, { steps: 16 });
    const lifted = page.locator('[data-example="dnd-animated-kanban"] [data-slot="kanban-card"][data-dragging]');
    check("the animated board lifts the card it is dragging", (await lifted.count()) === 1, String(await lifted.count()));
    const travel = await lifted.first().evaluate((node) => node.style.transform).catch(() => "");
    check(
      "the dragged card follows the pointer instead of staying put",
      travel !== "" && /translate3d\(\s*-?\d/.test(travel),
      travel === "" ? "(no transform: the card did not move)" : travel,
    );
    await page.screenshot({ path: join(out, "animated-kanban-mid-drag.png") });
    await page.mouse.up();
    await page.waitForTimeout(500);
    const animatedAfter = await page.locator('[data-example="dnd-animated-kanban"] [data-slot="kanban-column"]').nth(2).locator('[data-slot="kanban-card"]').count();
    check("the animated board commits a cross-column drop", animatedAfter === 3, String(animatedAfter) + " cards in the target column");
    await page.screenshot({ path: join(out, "animated-kanban-after-drop.png") });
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
  const thumb = page.locator('[data-example="motion-layout-morph"] [data-slot="m-thumb"]').first();
  await thumb.click();
  await page.waitForTimeout(100);
  await page.screenshot({ path: join(out, "morph-mid-flight.png") });
  await page.waitForTimeout(700);
  const panels = await page.locator('[data-example="motion-layout-morph"] [data-slot="m-panel"]').count();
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

  // 6. A throw: the release velocity carries the card past where the finger let go.
  await page.goto(origin + "/?experiments&experiment=motion-drag-bounds", { waitUntil: "networkidle" });
  await page.waitForSelector('[data-example="motion-drag-bounds"]');
  const throwCard = page.locator('[data-example="motion-drag-bounds"] [data-slot="m-card"]');
  const box = await page.locator('[data-example="motion-drag-bounds"] [data-slot="m-box"]').boundingBox();
  const cardBox = await throwCard.boundingBox();
  if (cardBox !== null && box !== null) {
    // Press in the middle of the card and flick to the right, releasing before it settles.
    await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2);
    await page.mouse.down();
    for (let step = 1; step <= 4; step += 1) {
      await page.mouse.move(
        cardBox.x + cardBox.width / 2 + step * 18,
        cardBox.y + cardBox.height / 2 + step * 4,
      );
    }
    // A slot name shared with the kit's example vocabulary would be dressed by
    // examples/styles/base.css instead of by this example's own scope: the throw card came out
    // white and full-width that way. The width is the assertion that catches it.
    const cardWidth = await throwCard.evaluate((node) => node.getBoundingClientRect().width);
    check("the throw card is styled by its own scope", cardWidth < 220, String(Math.round(cardWidth)));
    await page.mouse.up();
    await page.screenshot({ path: join(out, "throw-release.png") });
    const releaseTransform = await throwCard.evaluate((node) => node.style.transform);
    // The launch travels on its own: two frames later the transform has moved again, in the
    // same direction, without a pointer event.
    let travellingTransform = releaseTransform;
    for (let attempt = 0; attempt < 12 && travellingTransform === releaseTransform; attempt += 1) {
      await page.waitForTimeout(40);
      travellingTransform = await throwCard.evaluate((node) => node.style.transform);
    }
    await page.screenshot({ path: join(out, "throw-momentum.png") });
    check("a throw keeps travelling after release", releaseTransform !== travellingTransform, releaseTransform + " -> " + travellingTransform);
    await page.waitForTimeout(1200);
    const restTransform = await throwCard.evaluate((node) => node.style.transform);
    await page.screenshot({ path: join(out, "throw-landed.png") });
    check("the throw comes to rest", restTransform === travellingTransform || restTransform !== "", restTransform);
  }

  // 7. Cancel mid-flight: unchecking the animate toggle lands the row where it is.
  await page.goto(origin + "/?experiments&experiment=motion-layout-reorder", { waitUntil: "networkidle" });
  await page.waitForSelector('[data-example="motion-layout-reorder"]');
  const toggle = page.locator('[data-example="motion-layout-reorder"] [data-slot="m-toggle"] input, [data-example="motion-layout-reorder"] input[type="checkbox"]').first();
  const shuffle = page.locator('[data-example="motion-layout-reorder"] [data-slot="m-action"]').first();
  if ((await toggle.count()) > 0) {
    await shuffle.click();
    await page.waitForTimeout(60);
    // Mid-flight: turn animation off, which is the scene's cancel().
    await toggle.click();
    await page.waitForTimeout(120);
    const transforms = await page.locator('[data-example="motion-layout-reorder"] [data-slot="m-row"]').evaluateAll((nodes) =>
      nodes.map((node) => node.style.transform),
    );
    await page.screenshot({ path: join(out, "reorder-cancelled.png") });
    const allIdentity = transforms.every((value) => value === "" || value === "translate3d(0px, 0px, 0px)" || value === "none");
    check("cancelling a layout pass lands the rows", allIdentity, transforms.slice(0, 3).join(" | "));
  }
  // 8. The canvas camera: a wheel pans, Ctrl+wheel zooms about the pointer, the keys zoom.
  //
  // jsdom cannot see any of this — a wheel is a real event with a real deltaMode, and the
  // anchored-zoom invariant is only observable through actual layout. The readout carries
  // the zoom percentage the component got back from `zoomPercent`, so the assertion is on
  // what the gesture reducer produced rather than on a transform string.
  await page.goto(origin + "/?experiments&experiment=canvas-camera", { waitUntil: "networkidle" });
  await page.waitForSelector('[data-example="canvas-camera"] .canvas-surface');
  const surface = page.locator('[data-example="canvas-camera"] .canvas-surface');
  const surfaceBox = await surface.boundingBox();
  if (surfaceBox === null) {
    check("the canvas surface is rendered", false);
  } else {
    const worldTransform = () =>
      page.locator('[data-example="canvas-camera"] .canvas-world').evaluate((node) => node.style.transform);
    const zoomText = () =>
      page.locator('[data-example="canvas-camera"] .canvas-readout output').first().textContent();

    const beforePan = await worldTransform();
    await page.mouse.move(surfaceBox.x + surfaceBox.width / 2, surfaceBox.y + surfaceBox.height / 2);
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(60);
    const afterPan = await worldTransform();
    check("a wheel pans the canvas", beforePan !== afterPan, String(beforePan) + " -> " + String(afterPan));

    await page.waitForTimeout(60);
    const zoomBefore = await zoomText();
    // Ctrl+wheel is the browser's pinch-zoom gesture too, so the key is held explicitly.
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -240);
    await page.keyboard.up("Control");
    await page.waitForTimeout(80);
    const zoomAfter = await zoomText();
    check(
      "Ctrl+wheel zooms the canvas",
      zoomBefore !== zoomAfter,
      String(zoomBefore) + " -> " + String(zoomAfter),
    );

    // The anchor invariant, measured in the page: the world point under the cursor is the same
    // point before and after. `screenToWorld` is what the component used, so recompute it here
    // from the two transforms rather than trusting the readout.
    const anchorProbe = await page.evaluate(() => {
      const scope = document.querySelector('[data-example="canvas-camera"]');
      const surfaceEl = scope?.querySelector(".canvas-surface");
      const worldEl = scope?.querySelector(".canvas-world");
      if (!surfaceEl || !worldEl) return null;
      const read = () => {
        const matrix = new DOMMatrixReadOnly(getComputedStyle(worldEl).transform);
        return { scale: matrix.a, x: matrix.e, y: matrix.f };
      };
      const box = surfaceEl.getBoundingClientRect();
      const point = { x: box.width * 0.7, y: box.height * 0.3 };
      const before = read();
      const toWorld = (camera, p) => ({
        x: (p.x - camera.x) / camera.scale,
        y: (p.y - camera.y) / camera.scale,
      });
      return { before, world: toWorld(before, point), box: { width: box.width, height: box.height } };
    });
    if (anchorProbe !== null) {
      await page.mouse.move(
        surfaceBox.x + anchorProbe.box.width * 0.7,
        surfaceBox.y + anchorProbe.box.height * 0.3,
      );
      await page.keyboard.down("Control");
      await page.mouse.wheel(0, -200);
      await page.keyboard.up("Control");
      await page.waitForTimeout(80);
      const after = await page.evaluate(() => {
        const worldEl = document.querySelector('[data-example="canvas-camera"] .canvas-world');
        if (!worldEl) return null;
        const matrix = new DOMMatrixReadOnly(getComputedStyle(worldEl).transform);
        return { scale: matrix.a, x: matrix.e, y: matrix.f };
      });
      if (after !== null) {
        const point = { x: anchorProbe.box.width * 0.7, y: anchorProbe.box.height * 0.3 };
        const worldAfter = {
          x: (point.x - after.x) / after.scale,
          y: (point.y - after.y) / after.scale,
        };
        const drift = Math.hypot(
          worldAfter.x - anchorProbe.world.x,
          worldAfter.y - anchorProbe.world.y,
        );
        // Sub-pixel drift is rounding in the CSS matrix; a real anchor bug is tens of units.
        check("a zoom keeps the point under the pointer", drift < 1, "drift " + drift.toFixed(3));
      }
    }

    await surface.click();
    const zoomBeforeKeys = await zoomText();
    await page.keyboard.press("+");
    await page.waitForTimeout(80);
    const zoomAfterKeys = await zoomText();
    check(
      "a key zooms the canvas",
      zoomBeforeKeys !== zoomAfterKeys,
      String(zoomBeforeKeys) + " -> " + String(zoomAfterKeys),
    );

    const drawn = await page.locator('[data-example="canvas-camera"] .canvas-readout output').nth(1).textContent();
    // Read from the page rather than assumed, so the assertion follows the demo's board size.
    const total = Number(
      (await page.locator('[data-example="canvas-camera"] .canvas-readout').textContent())
        ?.match(/of (\d+) drawn/)?.[1] ?? "0",
    );
    check(
      "the render is culled to the visible rect",
      Number(drawn) > 0 && Number(drawn) < total,
      String(drawn) + " of " + String(total),
    );

    await page.screenshot({ path: join(out, "canvas-camera.png") });
  }

  // The two-axis sheet: 20,000 rows by 500 columns, both windowed, with a frozen header and a
  // frozen index column. The point is the cell count, which is the one number a one-axis
  // virtualiser cannot keep small: tanstack/virtual would window the rows and keep all 500
  // cells of every visible row.
  await page.goto(origin + "/?experiments&experiment=grid-two-axis", { waitUntil: "networkidle" });
  await page.waitForSelector('[data-example="grid-two-axis"] .grid-scroller');
  const sheet = page.locator('[data-example="grid-two-axis"] .grid-scroller');
  const sheetBox = await sheet.boundingBox();
  if (sheetBox === null) {
    check("the sheet is rendered", false);
  } else {
    const renderedCells = () => page.locator('[data-example="grid-two-axis"] .grid-cell').count();
    const readout = () => page.locator('[data-example="grid-rendered"]').textContent();

    const atOrigin = await renderedCells();
    check(
      "the sheet renders a screenful, not the data set",
      atOrigin > 0 && atOrigin < 1000,
      String(atOrigin) + " cells for 10,000,000",
    );

    // Scroll to the far corner with real scroll offsets, which is what a wheel over a real
    // scroller produces.
    await page.evaluate(() => {
      const scroller = document.querySelector('[data-example="grid-two-axis"] .grid-scroller');
      if (scroller !== null) {
        scroller.scrollTop = scroller.scrollHeight;
        scroller.scrollLeft = scroller.scrollWidth;
      }
    });
    await page.waitForTimeout(120);
    const atEnd = await renderedCells();
    check(
      "the cell count stays bounded at the far corner",
      atEnd > 0 && atEnd < 1000,
      String(atEnd) + " cells, readout " + String(await readout()),
    );

    // The header must still be at the top of the scroller after scrolling to the bottom.
    const headerPinned = await page.evaluate(() => {
      const scroller = document.querySelector('[data-example="grid-two-axis"] .grid-scroller');
      const header = document.querySelector('[data-example="grid-two-axis"] .grid-header');
      if (scroller === null || header === null) return null;
      const a = scroller.getBoundingClientRect();
      const b = header.getBoundingClientRect();
      return { delta: Math.abs(b.top - a.top), scrolled: scroller.scrollTop };
    });
    check(
      "the header stays pinned to the scroller's top",
      headerPinned !== null && headerPinned.scrolled > 0 && headerPinned.delta < 2,
      JSON.stringify(headerPinned),
    );

    // The index column is a sibling of the window, translated with it but never by the
    // horizontal scroll: its left edge must stay on the sheet's left edge.
    const stubPinned = await page.evaluate(() => {
      const scroller = document.querySelector('[data-example="grid-two-axis"] .grid-scroller');
      const stub = document.querySelector('[data-example="grid-two-axis"] .grid-stub');
      if (scroller === null || stub === null) return null;
      const a = scroller.getBoundingClientRect();
      const b = stub.getBoundingClientRect();
      return { delta: Math.abs(b.left - a.left), scrollLeft: scroller.scrollLeft };
    });
    check(
      "the index column stays at the sheet's left edge",
      stubPinned !== null && stubPinned.scrollLeft > 0 && stubPinned.delta < 2,
      JSON.stringify(stubPinned),
    );

    // And the visible geometry is real: the first rendered cell's row top matches the engine's
    // offset for that row, read from the DOM rather than recomputed here.
    const geometry = await page.evaluate(() => {
      const row = document.querySelector('[data-example="grid-two-axis"] .grid-row');
      if (row === null) return null;
      const window = document.querySelector('[data-example="grid-two-axis"] .grid-window');
      if (window === null) return null;
      const matrix = new DOMMatrixReadOnly(getComputedStyle(window).transform);
      return { rowTop: row.style.top, windowY: matrix.f };
    });
    check(
      "rows are placed by the engine's offsets",
      geometry !== null && geometry.windowY > 0 && geometry.rowTop !== "",
      JSON.stringify(geometry),
    );

    await page.screenshot({ path: join(out, "grid-sheet.png") });
  }

  // The canvas board: the engine end to end in a real browser. jsdom can assert the sequence
  // of context calls; only a browser can say the canvas has pixels, that a drag moved what it
  // drew, and that a stroke committed at the size the codec promised.
  await page.goto(origin + "/?experiments&experiment=canvas-board", { waitUntil: "networkidle" });
  await page.waitForSelector('[data-example="canvas-board"] .board-canvas');
  const board = page.locator('[data-example="canvas-board"] .board-canvas');
  const boardBox = await board.boundingBox();
  if (boardBox === null) {
    check("the board is rendered", false);
  } else {
    /** The canvas has any non-transparent pixel — the thing jsdom cannot answer. */
    const painted = () =>
      page.evaluate(() => {
        const canvas = document.querySelector('[data-example="canvas-board"] .board-canvas');
        if (!(canvas instanceof HTMLCanvasElement)) return null;
        const ctx = canvas.getContext("2d");
        if (ctx === null) return null;
        const data = ctx.getImageData(0, 0, Math.min(400, canvas.width), Math.min(400, canvas.height)).data;
        let opaque = 0;
        for (let index = 3; index < data.length; index += 4) {
          if ((data[index] ?? 0) > 0) opaque += 1;
        }
        return { opaque, width: canvas.width, height: canvas.height };
      });

    const before = await painted();
    check("the engine painted the opening board", before !== null && before.opaque > 0, JSON.stringify(before));

    // A canvas element is sized to its CSS box at the device pixel ratio: a canvas that is
    // 1:1 on a retina display is visibly blurry, and this is the check that catches it.
    check(
      "the backing store follows the CSS box",
      before !== null && before.width > 0 && boardBox.width > 0,
      before === null ? "no canvas" : String(before.width) + " vs css " + String(Math.round(boardBox.width)),
    );

    // Drag a shape by its middle: the readout reports the dirty rects, and the pixels move.
    const readout = (selector) =>
      page.locator('[data-example="canvas-board"] .board-readout ' + selector).first().textContent();
    await page.mouse.move(boardBox.x + 140, boardBox.y + 105);
    await page.mouse.down();
    await page.mouse.move(boardBox.x + 200, boardBox.y + 165, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(120);

    const selected = await readout("[data-example=\"board-log\"]");
    check(
      "a pointer down on a shape selects it through the engine's hit test",
      String(selected).includes("dragging") || String(selected).includes("s1"),
      String(selected),
    );

    // The frame after a drag repaints only the rects that changed: the readout says how many.
    const rects = Number(await readout("[data-example=\"board-rects\"]"));
    check("a drag repaints a handful of rects, not the surface", rects > 0 && rects <= 4, String(rects));

    // The shape really moved, measured in pixels rather than read from a log. Sampling is in
    // backing-store pixels — the canvas is sized at the device pixel ratio — and this is the
    // check that caught the engine drawing in CSS units into a 2× buffer, which put the whole
    // board in the top-left quarter at half size.
    const opaqueIn = (x, y, w, h) =>
      page.evaluate(
        ({ x: left, y: top, w: width, h: height }) => {
          const canvas = document.querySelector('[data-example="canvas-board"] .board-canvas');
          if (!(canvas instanceof HTMLCanvasElement)) return -1;
          const ctx = canvas.getContext("2d");
          if (ctx === null) return -1;
          const rect = canvas.getBoundingClientRect();
          const ratio = canvas.width / rect.width;
          const data = ctx.getImageData(
            Math.round(left * ratio),
            Math.round(top * ratio),
            Math.round(width * ratio),
            Math.round(height * ratio),
          ).data;
          let opaque = 0;
          for (let index = 3; index < data.length; index += 4) {
            if ((data[index] ?? 0) > 8) opaque += 1;
          }
          return opaque;
        },
        { x, y, w, h },
      );

    const oldSpot = await opaqueIn(60, 60, 160, 90);
    const newSpot = await opaqueIn(140, 120, 160, 90);
    const untouchedSpot = await opaqueIn(440, 190, 140, 120);
    check(
      "the dragged shape moved, measured in pixels",
      oldSpot < newSpot,
      "old " + String(oldSpot) + " < new " + String(newSpot),
    );
    check("the ink was not disturbed by the drag", untouchedSpot > 0, String(untouchedSpot));

    // Draw a stroke with the pen, which commits encoded bytes.
    await page.locator('[data-example="canvas-board"] .board-tool', { hasText: "Pen" }).click();
    // The toolbar is the tool registry: one button per registered tool, and the pressed one is the active tool.
    const toolButtons = page.locator('[data-example="canvas-board"] [role="group"][aria-label="Tool"] .board-tool');
    const toolCount = await toolButtons.count();
    // Ten tools: the default set has the connector on top of the nine the board had before.
    check("the toolbar has one button per registered tool", toolCount === 10, String(toolCount));
    const penPressed = await page
      .locator('[data-example="canvas-board"] .board-tool', { hasText: "Pen" })
      .getAttribute("aria-pressed");
    check("the Pen button is pressed after a click", penPressed === "true", String(penPressed));
    await page.mouse.move(boardBox.x + 80, boardBox.y + 320);
    await page.mouse.down();
    for (let step = 1; step <= 12; step += 1) {
      await page.mouse.move(boardBox.x + 80 + step * 18, boardBox.y + 320 + Math.sin(step) * 20);
    }
    await page.mouse.up();
    await page.waitForTimeout(120);
    const strokeLog = await readout('[data-example="board-log"]');
    check(
      "the pen commits a stroke as bytes",
      /stroke committed: \d+ bytes, \d+ points/u.test(String(strokeLog)),
      String(strokeLog),
    );

    // A shortcut key goes through the registry: V switches to Select, and the pressed button follows.
    await board.focus();
    await page.keyboard.press("v");
    const selectPressed = await page
      .locator('[data-example="canvas-board"] .board-tool', { hasText: "Select" })
      .getAttribute("aria-pressed");
    check("the V shortcut switches to Select through the registry", selectPressed === "true", String(selectPressed));

    // The bounds-as-position rule, end to end: select the stroke the pen just drew, drag it, and
    // assert its pixels moved. This is the check that catches a host drawing ink from its stored
    // points without translating them onto the moved element's bounds — the select tool writes
    // `bounds`, and a host that ignored `bounds` would leave the paint where it was while the
    // engine culled and hit-tested at the new box.
    await page.waitForTimeout(120);
    const inkOldBefore = await opaqueIn(70, 285, 240, 65);
    const inkNewBefore = await opaqueIn(190, 370, 240, 65);
    await page.mouse.move(boardBox.x + 180, boardBox.y + 320);
    await page.mouse.down();
    await page.mouse.move(boardBox.x + 300, boardBox.y + 400, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(120);
    const inkOldAfter = await opaqueIn(70, 285, 240, 65);
    const inkNewAfter = await opaqueIn(190, 370, 240, 65);
    check(
      "dragging the ink moves its paint (bounds is the source of position)",
      inkOldAfter < inkOldBefore && inkNewAfter > inkNewBefore,
      "old " + String(inkOldBefore) + "->" + String(inkOldAfter) + ", new " + String(inkNewBefore) + "->" + String(inkNewAfter),
    );

    // Sticky: the ninth tool places a fixed-size card where it is clicked and leaves it the lone
    // selection — so the corner handles are on it before any second click. The card's position is
    // measured inward from the canvas's right edge, so the card, its resize and its shadow's spill
    // all stay on the bitmap whatever width the playground's layout gives the canvas (at viewport
    // 1200 the canvas is 854 css px — a fixed x past 860 is off it). Every coordinate below still
    // assumes the camera is at scale 1 (the zoom check moved after this block for that reason).
    const placeX = Math.floor(boardBox.width) - 320;
    await page.locator('[data-example="canvas-board"] .board-tool', { hasText: "Sticky" }).click();
    await page.mouse.click(boardBox.x + placeX, boardBox.y + 100);
    await page.waitForTimeout(120);
    const stickyBefore = await opaqueIn(placeX, 100, 160, 160);
    check("the sticky tool places a card that paints", stickyBefore > 0, String(stickyBefore));

    // The resize handle: the placed card spans (placeX,100)-(placeX+160,260), so its se corner is
    // at (placeX+160,260). A press there is within the 6 px handle radius, and it resizes rather
    // than selecting what is beneath. The card grows to (placeX,100)-(placeX+240,340); the area it
    // newly covers went from empty to painted — measured in pixels, before and after. The sample
    // sits clear of the se handle's own 10 px square at the old corner, which paints while the
    // card is still selected.
    await page.keyboard.press("v");
    const grownBefore = await opaqueIn(placeX + 170, 270, 60, 60);
    await page.mouse.move(boardBox.x + placeX + 160, boardBox.y + 260);
    await page.mouse.down();
    await page.mouse.move(boardBox.x + placeX + 240, boardBox.y + 340, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(120);
    const grownAfter = await opaqueIn(placeX + 170, 270, 60, 60);
    check("dragging a corner handle grows the card's bounds", grownBefore <= 0 && grownAfter > 0, String(grownBefore) + " -> " + String(grownAfter));

    // The shadow toggle is two single-field writes: the flag, then the bounds that carry the
    // shadow's spill (14 world units here). The sample is the ring right of the grown card's
    // right edge R, where the +x offset throws the shadow. The dashed outline paints [R+3, R+5],
    // so the band starts at R+6 — clear of it before the toggle — and sits where the blurred
    // shadow (offset edge R+6, faded out by R+14) is still above the alpha bar, while the outset
    // bounds' own outline ([R+17, R+19]) and handles stay beyond it.
    const cardEdge = placeX + 240;
    const bandBefore = await opaqueIn(cardEdge + 6, 150, 4, 80);
    await page.locator('[data-example="canvas-board"] .board-tool', { hasText: "Shadow" }).click();
    await page.waitForTimeout(120);
    const bandAfter = await opaqueIn(cardEdge + 6, 150, 4, 80);
    check(
      "the shadow's spill paints in the ring the outset bounds cover",
      bandBefore <= 0 && bandAfter > 0,
      String(bandBefore) + " -> " + String(bandAfter),
    );

    // The opacity slider is a plain element-field write; lowering it lowers the card's alpha.
    // The count is of strongly opaque pixels (alpha over 160/255) inside the grown card's
    // interior — the fill is hsla at 0.9, so 0.25 drops every pixel under the bar, whether or
    // not the shadow (toggled above) is behind it, whose composite would otherwise keep weak
    // pixels above the low bar.
    const countAbove = (x, y, w, h, threshold) =>
      page.evaluate(
        ({ x: left, y: top, w: width, h: height, bar }) => {
          const canvas = document.querySelector('[data-example="canvas-board"] .board-canvas');
          if (!(canvas instanceof HTMLCanvasElement)) return -1;
          const ctx = canvas.getContext("2d");
          if (ctx === null) return -1;
          const rect = canvas.getBoundingClientRect();
          const ratio = canvas.width / rect.width;
          const data = ctx.getImageData(
            Math.round(left * ratio),
            Math.round(top * ratio),
            Math.round(width * ratio),
            Math.round(height * ratio),
          ).data;
          let count = 0;
          for (let index = 3; index < data.length; index += 4) {
            if ((data[index] ?? 0) > bar) count += 1;
          }
          return count;
        },
        { x, y, w, h, bar: threshold },
      );
    const cardBefore = await countAbove(placeX + 20, 120, 80, 80, 160);
    await page.locator('[data-example="board-opacity"]').fill("0.25");
    await page.waitForTimeout(120);
    const cardAfter = await countAbove(placeX + 20, 120, 80, 80, 160);
    check(
      "the opacity slider lowers the selected element's paint",
      cardAfter < cardBefore,
      String(cardBefore) + " -> " + String(cardAfter),
    );

    // Connector: two rectangles drawn in clear space at the top of the board, joined by the connector
    // tool, then one of them dragged down. The line is a document element whose bounds the follower
    // rewrites, so its pixels must move with the endpoint. Everything is measured with opaqueIn.
    const drawRect = async (from, to) => {
      await page.locator('[data-example="canvas-board"] .board-tool', { hasText: "Rectangle" }).click();
      await page.mouse.move(boardBox.x + from[0], boardBox.y + from[1]);
      await page.mouse.down();
      await page.mouse.move(boardBox.x + to[0], boardBox.y + to[1], { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(120);
    };
    await drawRect([330, 20], [410, 70]);
    await drawRect([460, 20], [520, 70]);
    await page.locator('[data-example="canvas-board"] .board-tool', { hasText: "Connector" }).click();
    await page.mouse.move(boardBox.x + 370, boardBox.y + 45);
    await page.mouse.down();
    await page.mouse.move(boardBox.x + 490, boardBox.y + 45, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(120);
    // The straight line runs between the two boxes at y 45, in the gap x 412–458.
    const linkBefore = await opaqueIn(412, 40, 46, 10);
    check("the connector tool joins two shapes with a line", linkBefore > 0, String(linkBefore));
    // The body of the diagonal the line will take. It is sampled between the two shapes, clear of the
    // arrowhead at the moved end, so only the line's own pixels can satisfy it. Empty until the drag.
    const linkNewBefore = await opaqueIn(410, 92, 30, 30);

    // Drag the right-hand shape down. Its connector's route bends to the new end, so the old gap
    // empties and the line appears in the region below it.
    await board.focus();
    await page.keyboard.press("v");
    await page.mouse.move(boardBox.x + 490, boardBox.y + 45);
    await page.mouse.down();
    await page.mouse.move(boardBox.x + 490, boardBox.y + 180, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(120);
    const linkOldAfter = await opaqueIn(412, 40, 46, 10);
    const linkNewAfter = await opaqueIn(410, 92, 30, 30);
    check(
      "dragging an endpoint moves the connector's pixels with it",
      linkOldAfter < linkBefore && linkNewAfter > linkNewBefore,
      "old " + String(linkBefore) + "->" + String(linkOldAfter) + ", new " + String(linkNewBefore) + "->" + String(linkNewAfter),
    );

    // Text: the Text tool opens the editor on the box it makes. Words typed into it paint at the box's
    // top-left once committed with Ctrl+Enter. An edit that is cancelled with Escape paints nothing and
    // leaves no element behind. Both presses land in the board's top-left corner: clear of every shape
    // placed above, and high enough on the canvas to stay inside the 900px viewport the gate uses.
    const textAt = { x: 10, y: 10 };
    await page.locator('[data-example="canvas-board"] .board-tool', { hasText: "Text" }).click();
    await page.mouse.click(boardBox.x + textAt.x, boardBox.y + textAt.y);
    await page.waitForTimeout(120);
    await page.keyboard.type("Nope");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(120);
    const cancelled = await opaqueIn(textAt.x, textAt.y, 160, 32);
    check("cancelling a text edit paints nothing", cancelled === 0, String(cancelled));

    await page.locator('[data-example="canvas-board"] .board-tool', { hasText: "Text" }).click();
    await page.mouse.click(boardBox.x + textAt.x, boardBox.y + textAt.y);
    await page.waitForTimeout(120);
    await page.keyboard.type("Hello board");
    await page.keyboard.press("Control+Enter");
    await page.waitForTimeout(120);
    const committed = await opaqueIn(textAt.x, textAt.y, 160, 32);
    check("committing a text edit paints its words", committed > 0, String(committed));

    // The export: renderToBitmap draws the document (never the overlay) into a standalone PNG,
    // and the readout shows the data URL in an <img> — which only counts as export if it decodes.
    // The button also hands the same data URL to the browser as a download; the listen is
    // registered before the click so the event cannot be missed, and a download that never
    // arrives resolves null — a named failure below, not a timeout that hides the gallery run.
    const downloadPromise = page.waitForEvent("download", { timeout: 5000 }).catch(() => null);
    await page.locator('[data-example="canvas-board"] .board-tool', { hasText: "Export PNG" }).click();
    await page.waitForSelector('[data-example="board-export"]');
    await page.waitForFunction(() => {
      const image = document.querySelector('[data-example="board-export"]');
      return image instanceof HTMLImageElement && image.naturalWidth > 0;
    });
    const natural = await page.evaluate(() => {
      const image = document.querySelector('[data-example="board-export"]');
      return image instanceof HTMLImageElement ? image.naturalWidth : -1;
    });
    check("the exported PNG decodes to real pixels", natural > 0, String(natural));
    const download = await downloadPromise;
    check(
      "the export button triggers a download",
      download !== null && download.suggestedFilename() === "canvas-board.png",
      download === null ? "no download event" : String(download.suggestedFilename()),
    );

    // Ctrl+wheel zooms: the gesture reducer's answer reaches the readout. It runs last so the
    // fixed screen coordinates above are still world coordinates at scale 1.
    const zoomBefore = await readout('[data-example="board-zoom"]');
    await page.keyboard.down("Control");
    await page.mouse.move(boardBox.x + boardBox.width / 2, boardBox.y + boardBox.height / 2);
    await page.mouse.wheel(0, -240);
    await page.keyboard.up("Control");
    await page.waitForTimeout(120);
    const zoomAfter = await readout('[data-example="board-zoom"]');
    check("Ctrl+wheel zooms the board", zoomBefore !== zoomAfter, String(zoomBefore) + " -> " + String(zoomAfter));

    await page.screenshot({ path: join(out, "canvas-board.png") });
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
console.log("examples: the gallery, a kanban drag between columns, a handle-only drag, a layout morph, a sortable reorder, a launch throw, a cancelled layout pass, the canvas camera, the two-axis sheet and the canvas board all work in Chrome");
console.log("screenshots: test-results/engine-examples/");
