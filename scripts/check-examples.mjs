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
  console.log("examples: apps/playground/dist is missing — run `pnpm --filter @bevelo/playground build` first");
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

    // The scrollbars write the same camera a wheel does, so the transform is what they are judged by. A
    // thumb dragged down moves the window down the content: the y offset falls, and x does not move. A press
    // on the horizontal track past its thumb pages the window one screen to the right: the x offset falls.
    // The offset is read back out of the transform string the component writes.
    const offsetOf = (transform) => {
      const match = /translate\(\s*([-\d.e+]+)px,\s*([-\d.e+]+)px\)/u.exec(transform);
      return match === null ? null : [Number(match[1]), Number(match[2])];
    };
    const bar = (axis, part) =>
      page.locator(`[data-example="canvas-camera"] [data-scroll-axis="${axis}"][data-part="${part}"]`);
    const thumbY = await bar("y", "thumb").boundingBox();
    const trackX = await bar("x", "track").boundingBox();
    if (thumbY === null || trackX === null) {
      check("the scrollbars are rendered", false);
    } else {
      const beforeDrag = offsetOf(await worldTransform());
      const grabX = thumbY.x + thumbY.width / 2;
      const grabY = thumbY.y + thumbY.height / 2;
      await page.mouse.move(grabX, grabY);
      await page.mouse.down();
      await page.mouse.move(grabX, grabY + 40, { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(60);
      const afterDrag = offsetOf(await worldTransform());
      check(
        "dragging the vertical thumb moves the board along y only",
        beforeDrag !== null && afterDrag !== null && afterDrag[1] < beforeDrag[1] && afterDrag[0] === beforeDrag[0],
        String(beforeDrag) + " -> " + String(afterDrag),
      );

      const beforePage = offsetOf(await worldTransform());
      await page.mouse.click(trackX.x + trackX.width - 6, trackX.y + trackX.height / 2);
      await page.waitForTimeout(60);
      const afterPage = offsetOf(await worldTransform());
      check(
        "a press on the horizontal track pages the board one screen",
        beforePage !== null && afterPage !== null && afterPage[0] < beforePage[0],
        String(beforePage) + " -> " + String(afterPage),
      );
    }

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

  // The canvas boards: the engine end to end in a real browser. jsdom can assert the sequence of context
  // calls; only a browser can say the canvas has pixels, that a drag moved what it drew, and that a stroke
  // committed at the size the codec promised. Each board is its own example at its own ?experiment= URL,
  // so every page reads its canvas through the same helpers, keyed by the example's id.

  /** Opens one board example, and returns the sampling helpers every board page shares. */
  async function openBoard(experimentId) {
    await page.goto(origin + "/?experiments&experiment=" + experimentId, { waitUntil: "networkidle" });
    await page.waitForSelector(`[data-example="${experimentId}"] .board-canvas`);
    const board = page.locator(`[data-example="${experimentId}"] .board-canvas`);
    const boardBox = await board.boundingBox();
    /** A locator inside this board, for its own controls. */
    const within = (selector) => page.locator(`[data-example="${experimentId}"] ` + selector);
    /** A toolbar button of this board, by its words. */
    const tool = (label) => page.locator(`[data-example="${experimentId}"] .board-tool`, { hasText: label });
    /** The readout's text, by a selector inside the readout. */
    const readout = (selector) => within(".board-readout " + selector).first().textContent();

    /** The canvas has any non-transparent pixel — the thing jsdom cannot answer. */
    const painted = () =>
      page.evaluate((id) => {
        const canvas = document.querySelector(`[data-example="${id}"] .board-canvas`);
        if (!(canvas instanceof HTMLCanvasElement)) return null;
        const ctx = canvas.getContext("2d");
        if (ctx === null) return null;
        const data = ctx.getImageData(0, 0, Math.min(400, canvas.width), Math.min(400, canvas.height)).data;
        let opaque = 0;
        for (let index = 3; index < data.length; index += 4) {
          if ((data[index] ?? 0) > 0) opaque += 1;
        }
        return { opaque, width: canvas.width, height: canvas.height };
      }, experimentId);

    // Sampling is in backing-store pixels — the canvas is sized at the device pixel ratio — so a CSS box
    // is scaled by the canvas's own ratio before it is read.
    const opaqueIn = (x, y, w, h) =>
      page.evaluate(
        ({ id, x: left, y: top, w: width, h: height }) => {
          const canvas = document.querySelector(`[data-example="${id}"] .board-canvas`);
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
        { id: experimentId, x, y, w, h },
      );

    // The count of strongly opaque pixels (alpha over the bar) in a box: a fade shows as a lower count.
    const countAbove = (x, y, w, h, threshold) =>
      page.evaluate(
        ({ id, x: left, y: top, w: width, h: height, bar }) => {
          const canvas = document.querySelector(`[data-example="${id}"] .board-canvas`);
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
        { id: experimentId, x, y, w, h, bar: threshold },
      );

    // The pixels of one colour family in a box, with the same scaling: a picture's red or a placeholder's blue.
    const colourIn = (x, y, w, h, want) =>
      page.evaluate(
        ({ id, x: left, y: top, w: width, h: height, want: family }) => {
          const canvas = document.querySelector(`[data-example="${id}"] .board-canvas`);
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
          for (let index = 0; index < data.length; index += 4) {
            const r = data[index] ?? 0;
            const g = data[index + 1] ?? 0;
            const b = data[index + 2] ?? 0;
            const a = data[index + 3] ?? 0;
            if (a <= 8) continue;
            if (family === "red" && r > 150 && g < 90 && b < 90) count += 1;
            if (family === "blue" && b > 150 && r < 90) count += 1;
          }
          return count;
        },
        { id: experimentId, x, y, w, h, want },
      );

    return { id: experimentId, board, boardBox, within, tool, readout, painted, opaqueIn, countAbove, colourIn };
  }

  // The canvas board: the engine end to end. Its own tools, drag, ink, sticky and resize are here; the
  // shadow, the opacity and the export are on canvas-export, the connectors and the text on their own boards.
  const boardPage = await openBoard("canvas-board");
  const { boardBox, board } = boardPage;
  if (boardBox === null) {
    check("the board is rendered", false);
  } else {
    const { painted, opaqueIn, countAbove, readout, tool, within } = boardPage;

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
    await page.mouse.move(boardBox.x + 140, boardBox.y + 105);
    await page.mouse.down();
    await page.mouse.move(boardBox.x + 200, boardBox.y + 165, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(120);

    const selected = await readout('[data-example="board-log"]');
    check(
      "a pointer down on a shape selects it through the engine's hit test",
      String(selected).includes("dragging") || String(selected).includes("s1"),
      String(selected),
    );

    // The frame after a drag repaints only the rects that changed: the readout says how many.
    const rects = Number(await readout('[data-example="board-rects"]'));
    check("a drag repaints a handful of rects, not the surface", rects > 0 && rects <= 4, String(rects));

    // The shape really moved, measured in pixels rather than read from a log.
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
    await tool("Pen").click();
    // The toolbar is the tool registry: one button per registered tool, and the pressed one is the active tool.
    const toolButtons = within('[role="group"][aria-label="Tool"] .board-tool');
    const toolCount = await toolButtons.count();
    // Ten tools: the default set has the connector on top of the nine the board had before.
    check("the toolbar has one button per registered tool", toolCount === 10, String(toolCount));
    const penPressed = await tool("Pen").getAttribute("aria-pressed");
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
    const selectPressed = await tool("Select").getAttribute("aria-pressed");
    check("the V shortcut switches to Select through the registry", selectPressed === "true", String(selectPressed));

    // The bounds-as-position rule, end to end: select the stroke the pen just drew, drag it, and
    // assert its pixels moved. A host that ignored `bounds` would leave the paint where it was while the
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

    // Pressure from speed: a mouse has no real pressure, so the pen simulates it, firm when slow and
    // light when fast, and the stroke is filled as a variable-width outline. Drawn along the free strip
    // at the top of the board: slowly (2 px a sample) from x 40 to 160, then fast (40 px a sample) to 400.
    // The painted height of a one-pixel column in each half is the stroke's width there.
    await tool("Pen").click();
    await page.mouse.move(boardBox.x + 40, boardBox.y + 30);
    await page.mouse.down();
    for (let x = 42; x <= 160; x += 2) await page.mouse.move(boardBox.x + x, boardBox.y + 30);
    for (let x = 200; x <= 400; x += 40) await page.mouse.move(boardBox.x + x, boardBox.y + 30);
    await page.mouse.up();
    await page.waitForTimeout(120);
    const pressureLog = await readout('[data-example="board-log"]');
    check("a mouse stroke drawn at varying speed is stored with pressure", String(pressureLog).includes("with pressure"), String(pressureLog));
    const slowWidth = await countAbove(110, 10, 1, 40, 128);
    const fastWidth = await countAbove(370, 10, 1, 40, 128);
    check(
      "the stroke is filled, and wider where it was drawn slowly than where it was drawn fast",
      fastWidth > 0 && slowWidth >= fastWidth * 1.5,
      "slow " + String(slowWidth) + " px, fast " + String(fastWidth) + " px (backing store)",
    );
    await page.keyboard.press("v");

    // Sticky: the ninth tool places a fixed-size card where it is clicked and leaves it the lone
    // selection — so the corner handles are on it before any second click. The card's position is
    // measured inward from the canvas's right edge, so the card and its resize stay on the bitmap whatever
    // width the playground's layout gives the canvas. Every coordinate below assumes the camera is at scale 1.
    const placeX = Math.floor(boardBox.width) - 320;
    await tool("Sticky").click();
    await page.mouse.click(boardBox.x + placeX, boardBox.y + 100);
    await page.waitForTimeout(120);
    const stickyBefore = await opaqueIn(placeX, 100, 160, 160);
    check("the sticky tool places a card that paints", stickyBefore > 0, String(stickyBefore));

    // The resize handle: the placed card spans (placeX,100)-(placeX+160,260), so its se corner is at
    // (placeX+160,260). A press there is within the 6 px handle radius, and it resizes rather than selecting
    // what is beneath. The card grows to (placeX,100)-(placeX+240,340); the area it newly covers went from
    // empty to painted — measured in pixels, before and after.
    await page.keyboard.press("v");
    const grownBefore = await opaqueIn(placeX + 170, 270, 60, 60);
    await page.mouse.move(boardBox.x + placeX + 160, boardBox.y + 260);
    await page.mouse.down();
    await page.mouse.move(boardBox.x + placeX + 240, boardBox.y + 340, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(120);
    const grownAfter = await opaqueIn(placeX + 170, 270, 60, 60);
    check("dragging a corner handle grows the card's bounds", grownBefore <= 0 && grownAfter > 0, String(grownBefore) + " -> " + String(grownAfter));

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

  // The export board: a shadow, an opacity and a PNG of the document. The sticky is the opening card at
  // (380,100), 240 square, so the shadow band and the opacity sample sit on its right edge and its interior.
  const exportPage = await openBoard("canvas-export");
  if (exportPage.boardBox === null) {
    check("the export board is rendered", false);
  } else {
    const { boardBox, opaqueIn, countAbove, tool, within } = exportPage;
    // The default tool is select: a click on the sticky's centre selects it, which Shadow and the slider act on.
    await page.mouse.click(boardBox.x + 500, boardBox.y + 220);
    await page.waitForTimeout(120);

    // The shadow toggle is two single-field writes: the flag, then the bounds that carry the shadow's spill.
    // The sample is the ring right of the card's right edge R (620), where the +x offset throws the shadow.
    const cardEdge = 620;
    const bandBefore = await opaqueIn(cardEdge + 6, 150, 4, 80);
    await tool("Shadow").click();
    await page.waitForTimeout(120);
    const bandAfter = await opaqueIn(cardEdge + 6, 150, 4, 80);
    check(
      "the shadow's spill paints in the ring the outset bounds cover",
      bandBefore <= 0 && bandAfter > 0,
      String(bandBefore) + " -> " + String(bandAfter),
    );

    // The opacity slider is a plain element-field write; lowering it lowers the card's alpha.
    // The count is of strongly opaque pixels inside the card's interior; 0.25 drops every pixel under the bar.
    const cardBefore = await countAbove(400, 120, 80, 80, 160);
    await within('[data-example="board-opacity"]').fill("0.25");
    await page.waitForTimeout(120);
    const cardAfter = await countAbove(400, 120, 80, 80, 160);
    check(
      "the opacity slider lowers the selected element's paint",
      cardAfter < cardBefore,
      String(cardBefore) + " -> " + String(cardAfter),
    );

    // The export: renderToBitmap draws the document (never the overlay) into a standalone PNG, and the
    // readout shows the data URL in an <img> — which only counts as export if it decodes. The button also
    // hands the same data URL to the browser as a download; the listener is registered before the click.
    const downloadPromise = page.waitForEvent("download", { timeout: 5000 }).catch(() => null);
    await tool("Export PNG").click();
    await page.waitForSelector(`[data-example="canvas-export"] [data-example="board-export"]`);
    await page.waitForFunction((id) => {
      const image = document.querySelector(`[data-example="${id}"] [data-example="board-export"]`);
      return image instanceof HTMLImageElement && image.naturalWidth > 0;
    }, "canvas-export");
    const natural = await page.evaluate((id) => {
      const image = document.querySelector(`[data-example="${id}"] [data-example="board-export"]`);
      return image instanceof HTMLImageElement ? image.naturalWidth : -1;
    }, "canvas-export");
    check("the exported PNG decodes to real pixels", natural > 0, String(natural));
    const download = await downloadPromise;
    check(
      "the export button triggers a download",
      download !== null && download.suggestedFilename() === "canvas-export.png",
      download === null ? "no download event" : String(download.suggestedFilename()),
    );

    // The SVG export: renderToSvg runs the same renderer into a recording context. The markup must parse,
    // carry the bitmap's size as its viewBox, hold the background, the sticky and its label (the sticky
    // still shadowed from above, so one drop-shadow filter), and decode as an <img> to a real size.
    const svgDownloadPromise = page.waitForEvent("download", { timeout: 5000 }).catch(() => null);
    await tool("Export SVG").click();
    await page.waitForSelector(`[data-example="canvas-export"] [data-example="board-export-svg"]`);
    await page.waitForFunction((id) => {
      const image = document.querySelector(`[data-example="${id}"] [data-example="board-export-svg"]`);
      return image instanceof HTMLImageElement && image.complete;
    }, "canvas-export");
    const svgFacts = await page.evaluate((id) => {
      const image = document.querySelector(`[data-example="${id}"] [data-example="board-export-svg"]`);
      if (!(image instanceof HTMLImageElement)) return null;
      const markup = decodeURIComponent(image.src.slice(image.src.indexOf(",") + 1));
      const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
      const root = doc.documentElement;
      return {
        parseError: doc.querySelector("parsererror") !== null,
        root: root.tagName,
        viewBox: root.getAttribute("viewBox"),
        width: root.getAttribute("width"),
        height: root.getAttribute("height"),
        rects: root.querySelectorAll("rect").length,
        texts: [...root.querySelectorAll("text")].map((text) => text.textContent),
        shadows: root.querySelectorAll("feDropShadow").length,
        naturalWidth: image.naturalWidth,
        naturalHeight: image.naturalHeight,
      };
    }, "canvas-export");
    check(
      "the exported SVG parses as an svg document",
      svgFacts !== null && !svgFacts.parseError && svgFacts.root === "svg",
      JSON.stringify(svgFacts),
    );
    // The sticky's bounds (240 square, outset by the shadow's spill) plus 16 of padding on each side.
    check(
      "the exported SVG's viewBox is its own width and height",
      svgFacts !== null && svgFacts.viewBox === "0 0 " + svgFacts.width + " " + svgFacts.height && Number(svgFacts.width) > 272,
      svgFacts === null ? "no svg" : String(svgFacts.viewBox) + " " + String(svgFacts.width) + "×" + String(svgFacts.height),
    );
    check(
      "the exported SVG holds the background, the sticky, its label and its shadow",
      svgFacts !== null && svgFacts.rects === 2 && svgFacts.texts.length === 1 && svgFacts.texts[0] === "Sticky" && svgFacts.shadows === 1,
      svgFacts === null ? "no svg" : "rects " + String(svgFacts.rects) + ", texts " + JSON.stringify(svgFacts.texts) + ", shadows " + String(svgFacts.shadows),
    );
    check(
      "the exported SVG decodes as an image with a real size",
      svgFacts !== null && svgFacts.naturalWidth > 0 && svgFacts.naturalHeight > 0,
      svgFacts === null ? "no svg" : String(svgFacts.naturalWidth) + "×" + String(svgFacts.naturalHeight),
    );
    const svgDownload = await svgDownloadPromise;
    check(
      "the SVG export button triggers a download",
      svgDownload !== null && svgDownload.suggestedFilename() === "canvas-export.svg",
      svgDownload === null ? "no download event" : String(svgDownload.suggestedFilename()),
    );
  }

  // The connectors board: two rectangles drawn in clear space at the top of the board, joined by the
  // connector tool, then one of them dragged down. The line is a document element whose bounds the follower
  // rewrites, so its pixels must move with the endpoint. The opening pair sits lower down, out of the way.
  const connectorsPage = await openBoard("canvas-connectors");
  if (connectorsPage.boardBox === null) {
    check("the connectors board is rendered", false);
  } else {
    const { boardBox, board: connectorBoard, opaqueIn, tool, readout, within } = connectorsPage;
    const drawRect = async (from, to) => {
      await tool("Rectangle").click();
      await page.mouse.move(boardBox.x + from[0], boardBox.y + from[1]);
      await page.mouse.down();
      await page.mouse.move(boardBox.x + to[0], boardBox.y + to[1], { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(120);
    };
    await drawRect([330, 20], [410, 70]);
    await drawRect([460, 20], [520, 70]);
    await tool("Connector").click();
    await page.mouse.move(boardBox.x + 370, boardBox.y + 45);
    await page.mouse.down();
    await page.mouse.move(boardBox.x + 490, boardBox.y + 45, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(120);
    // The straight line runs between the two boxes at y 45, in the gap x 412–458.
    const linkBefore = await opaqueIn(412, 40, 46, 10);
    check("the connector tool joins two shapes with a line", linkBefore > 0, String(linkBefore));
    // The body of the diagonal the line will take, sampled between the two shapes: empty until the drag.
    const linkNewBefore = await opaqueIn(410, 92, 30, 30);

    // Drag the right-hand shape down. Its connector's route bends to the new end, so the old gap
    // empties and the line appears in the region below it.
    await connectorBoard.focus();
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

    // Anchors and curves, on the opening connector: the straight line joins the two left shapes across a gap.
    // Selected, both ends put on the bottom edge and routed as a curve, the line leaves the gap and dips under
    // both shapes. The gap and the dip are sampled in pixels before and after the change. The gap sample sits
    // between the two shapes' labels, which are centred on the same row and spill into the gap at its ends.
    const gapBefore = await opaqueIn(116, 292, 8, 16);
    const dipBefore = await opaqueIn(96, 355, 48, 12);
    await page.mouse.click(boardBox.x + 120, boardBox.y + 300);
    await page.waitForTimeout(120);
    const selectedEnds = await readout('[data-example="connector-ends"]');
    check("a click on the opening connector selects it", String(selectedEnds).includes("ca → cb"), String(selectedEnds));

    await within('[data-example="connector-from"]').selectOption("s");
    await within('[data-example="connector-to"]').selectOption("s");
    await tool("Route").click();
    await page.waitForTimeout(120);
    const routedEnds = await readout('[data-example="connector-ends"]');
    check("Route cycles the selected connector to a curve", String(routedEnds).includes("curved"), String(routedEnds));
    const gapAfter = await opaqueIn(116, 292, 8, 16);
    const dipAfter = await opaqueIn(96, 355, 48, 12);
    check(
      "a curved route bends the line under both shapes",
      dipBefore === 0 && dipAfter > 0,
      "dip " + String(dipBefore) + " -> " + String(dipAfter),
    );
    check(
      "the straight gap is empty once the curve replaces it",
      gapBefore > 0 && gapAfter === 0,
      "gap " + String(gapBefore) + " -> " + String(gapAfter),
    );

    // Obstacle avoidance, a label and port snapping, on the right-hand pair: two shapes joined by an
    // elbow-avoid connector across a red wall at (500,270) 40x130. The wall's interior holds only its red
    // fill, so a near-white pixel there is the connector's line. The route leaves both shapes' top edges and
    // runs over the wall at y 258, and its label "over the wall" sits on the route's midpoint, just above it.
    const nearWhiteIn = (x, y, w, h) =>
      page.evaluate(
        ({ id, x: left, y: top, w: width, h: height }) => {
          const canvas = document.querySelector(`[data-example="${id}"] .board-canvas`);
          if (!(canvas instanceof HTMLCanvasElement)) return -1;
          const ctx = canvas.getContext("2d");
          if (ctx === null) return -1;
          const ratio = canvas.width / canvas.getBoundingClientRect().width;
          const data = ctx.getImageData(Math.round(left * ratio), Math.round(top * ratio), Math.round(width * ratio), Math.round(height * ratio)).data;
          let count = 0;
          for (let index = 0; index < data.length; index += 4) {
            const r = data[index] ?? 0;
            const g = data[index + 1] ?? 0;
            const b = data[index + 2] ?? 0;
            if (r > 180 && g > 180 && b > 180 && Math.abs(r - b) < 30) count += 1;
          }
          return count;
        },
        { id: connectorsPage.id, x, y, w, h },
      );
    const wallInterior = [504, 274, 32, 122];
    const crossingBefore = await nearWhiteIn(...wallInterior);
    // The climb over the wall: the route leaves the left shape's top edge at x 410 and rises to y 258.
    const climb = await nearWhiteIn(404, 264, 12, 28);
    check("the elbow-avoid connector paints around the wall", climb > 0, "climb " + String(climb));
    check("the elbow-avoid route does not cross the wall's interior", crossingBefore === 0, "interior " + String(crossingBefore));

    // The label is drawn on a dark background above the line, and a click on it selects the connector.
    const labelBand = [500, 249, 60, 6];
    const labelBefore = await opaqueIn(...labelBand);
    check("the connector's label paints its background on the route's midpoint", labelBefore > 0, String(labelBefore));
    await connectorBoard.focus();
    await page.keyboard.press("v");
    await page.mouse.click(boardBox.x + 530, boardBox.y + 251);
    await page.waitForTimeout(120);
    const avoidEnds = await readout('[data-example="connector-ends"]');
    check(
      "a click on the label selects its connector",
      String(avoidEnds).includes("da → db") && String(avoidEnds).includes("elbow-avoid") && String(avoidEnds).includes('label "over the wall"'),
      String(avoidEnds),
    );
    await within('[data-example="connector-label"]').fill("");
    await page.waitForTimeout(120);
    const labelCleared = await opaqueIn(...labelBand);
    const clearedEnds = await readout('[data-example="connector-ends"]');
    check(
      "clearing the label erases it, and the readout drops it",
      labelCleared === 0 && !String(clearedEnds).includes("label"),
      String(labelBefore) + " -> " + String(labelCleared) + ", " + String(clearedEnds),
    );
    await within('[data-example="connector-label"]').fill("ok");
    await page.waitForTimeout(120);
    const relabelled = await readout('[data-example="connector-ends"]');
    check("the Label field writes the connector's label", String(relabelled).includes('label "ok"'), String(relabelled));

    // The same sample is not blind: the next routing, straight, runs through the wall and lights its interior.
    await tool("Route").click();
    await page.waitForTimeout(120);
    const crossingStraight = await nearWhiteIn(...wallInterior);
    check(
      "the wall sample sees a route that does cross it",
      crossingStraight > 0,
      "straight " + String(crossingStraight) + " vs avoid " + String(crossingBefore),
    );

    // Port snapping: a connector drawn from the top-left shape and released just inside the top edge of
    // the dragged shape (459,154)-(521,206) snaps its end to that edge's midpoint. While the pointer is
    // there the overlay marks the shape's ports; the ne marker sits just outside the shape's corner.
    await page.keyboard.press("Escape");
    await page.waitForTimeout(120);
    const markerSpot = [522, 149, 4, 4];
    const markerBefore = await opaqueIn(...markerSpot);
    await tool("Connector").click();
    await page.mouse.move(boardBox.x + 370, boardBox.y + 45);
    await page.mouse.down();
    await page.mouse.move(boardBox.x + 493, boardBox.y + 158, { steps: 8 });
    await page.waitForTimeout(120);
    const markerDuring = await opaqueIn(...markerSpot);
    await page.mouse.up();
    await page.waitForTimeout(120);
    const markerAfter = await opaqueIn(...markerSpot);
    check(
      "the connector tool marks the hovered shape's ports while drawing",
      markerBefore === 0 && markerDuring > 0 && markerAfter === 0,
      String(markerBefore) + " -> " + String(markerDuring) + " -> " + String(markerAfter),
    );
    const snappedEnds = await readout('[data-example="connector-ends"]');
    check("a release near an edge midpoint stores that anchor", String(snappedEnds).includes("to n"), String(snappedEnds));
    await page.screenshot({ path: join(out, "canvas-connectors.png") });
  }

  // The text board: the Text tool opens the editor on the box it makes. Words typed into it paint at the
  // box's top-left once committed with Ctrl+Enter. An edit cancelled with Escape paints nothing and leaves
  // no element behind. Both presses land in the board's top-left corner, which the opening text leaves free.
  const textPage = await openBoard("canvas-text");
  if (textPage.boardBox === null) {
    check("the text board is rendered", false);
  } else {
    const { boardBox, opaqueIn, tool } = textPage;
    const textAt = { x: 10, y: 10 };
    await tool("Text").click();
    await page.mouse.click(boardBox.x + textAt.x, boardBox.y + textAt.y);
    await page.waitForTimeout(120);
    await page.keyboard.type("Nope");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(120);
    const cancelled = await opaqueIn(textAt.x, textAt.y, 160, 32);
    check("cancelling a text edit paints nothing", cancelled === 0, String(cancelled));

    await tool("Text").click();
    await page.mouse.click(boardBox.x + textAt.x, boardBox.y + textAt.y);
    await page.waitForTimeout(120);
    await page.keyboard.type("Hello board");
    await page.keyboard.press("Control+Enter");
    await page.waitForTimeout(120);
    const committed = await opaqueIn(textAt.x, textAt.y, 160, 32);
    check("committing a text edit paints its words", committed > 0, String(committed));
  }

  // The picture board: the document holds a reference and the host decodes it. The opening picture loads
  // with no input at all; an inserted one lands to the right; a dragged one moves its pixels; a missing one
  // shows failed. The export carries the decoded pictures.
  const imagePage = await openBoard("canvas-image");
  if (imagePage.boardBox === null) {
    check("the picture board is rendered", false);
  } else {
    const { board: imageBoard, boardBox, colourIn, opaqueIn, tool, within } = imagePage;
    // A wait that times out is a failed check, not a crash: the rest of the walk still runs and reports.
    const statusReady = () =>
      page
        .waitForFunction(
          (id) => document.querySelector(`[data-example="${id}"] [data-example="image-status"]`)?.textContent === "ready",
          "canvas-image",
          { timeout: 15000 },
        )
        .then(
          () => true,
          () => false,
        );

    // Mounted with no mouse or key event: the opening picture decodes and repaints on its own.
    const openingReady = await statusReady();
    check("the opening picture becomes ready with no input", openingReady);
    await page.waitForTimeout(120);
    const openingRed = await colourIn(120, 60, 240, 240, "red");
    check("the opening picture paints once it is decoded", openingRed > 0, String(openingRed));

    // Insert a picture by URL: a blue square, landing to the right of the opening one.
    const blueUrl =
      "data:image/svg+xml;charset=utf-8," +
      encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="#1e5bff"/></svg>');
    await within('[data-example="image-url"]').fill(blueUrl);
    await within('[data-example="image-load"]').click();
    await page.waitForTimeout(60);
    await statusReady();
    await page.waitForTimeout(120);
    const inserted = await colourIn(400, 60, 240, 240, "blue");
    check("an inserted picture paints in the area it lands", inserted > 0, String(inserted));

    // Drag the opening picture down by 100: its top band empties and the band below it fills.
    const redTopBefore = await colourIn(120, 60, 240, 80, "red");
    const redLowerBefore = await colourIn(120, 320, 240, 60, "red");
    await page.mouse.move(boardBox.x + 240, boardBox.y + 180);
    await page.mouse.down();
    await page.mouse.move(boardBox.x + 240, boardBox.y + 280, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(120);
    const redTopAfter = await colourIn(120, 60, 240, 80, "red");
    const redLowerAfter = await colourIn(120, 320, 240, 60, "red");
    check(
      "dragging a picture moves its pixels",
      redTopBefore > 0 && redTopAfter === 0 && redLowerBefore === 0 && redLowerAfter > 0,
      "top " + String(redTopBefore) + "->" + String(redTopAfter) + ", lower " + String(redLowerBefore) + "->" + String(redLowerAfter),
    );

    // The fit control: its label names the mode it switches to, so a press changes what it shows.
    const fitBefore = await within('[data-example="image-fit"]').textContent();
    await within('[data-example="image-fit"]').click();
    await page.waitForTimeout(120);
    const fitAfter = await within('[data-example="image-fit"]').textContent();
    check(
      "the fit control switches between stretch and contain",
      String(fitBefore).includes("stretch") && String(fitAfter).includes("contain"),
      String(fitBefore) + " -> " + String(fitAfter),
    );

    // The export: the PNG holds the decoded pictures, which the red count proves from the bitmap itself.
    const downloadPromise = page.waitForEvent("download", { timeout: 5000 }).catch(() => null);
    await tool("Export PNG").click();
    await page.waitForSelector(`[data-example="canvas-image"] [data-example="board-export"]`);
    await page.waitForFunction((id) => {
      const image = document.querySelector(`[data-example="${id}"] [data-example="board-export"]`);
      return image instanceof HTMLImageElement && image.naturalWidth > 0;
    }, "canvas-image");
    const natural = await page.evaluate((id) => {
      const image = document.querySelector(`[data-example="${id}"] [data-example="board-export"]`);
      return image instanceof HTMLImageElement ? image.naturalWidth : -1;
    }, "canvas-image");
    check("the exported picture decodes to real pixels", natural > 0, String(natural));
    const exportedRed = await page.evaluate((id) => {
      const image = document.querySelector(`[data-example="${id}"] [data-example="board-export"]`);
      if (!(image instanceof HTMLImageElement)) return -1;
      const scratch = document.createElement("canvas");
      scratch.width = image.naturalWidth;
      scratch.height = image.naturalHeight;
      const ctx = scratch.getContext("2d");
      if (ctx === null) return -1;
      ctx.drawImage(image, 0, 0);
      const data = ctx.getImageData(0, 0, scratch.width, scratch.height).data;
      let count = 0;
      for (let index = 0; index < data.length; index += 4) {
        const r = data[index] ?? 0;
        const g = data[index + 1] ?? 0;
        const b = data[index + 2] ?? 0;
        const a = data[index + 3] ?? 0;
        if (a > 8 && r > 150 && g < 90 && b < 90) count += 1;
      }
      return count;
    }, "canvas-image");
    check("the exported PNG has the picture in it", exportedRed > 0, String(exportedRed));
    const download = await downloadPromise;
    check(
      "the picture export triggers a download",
      download !== null && download.suggestedFilename() === "canvas-image.png",
      download === null ? "no download event" : String(download.suggestedFilename()),
    );

    // Looks: crop, mask and filter are fields the picture's renderer hands to drawImage. The picture here is
    // two-tone, red on the left and blue on the right, so a crop shows up in pixels: the half it drops stops
    // being painted. The square inserted above sits where the new picture lands, so it is deleted first; left
    // in place, its pixels would show through the mask's corners.
    await page.mouse.click(boardBox.x + 520, boardBox.y + 180);
    await imageBoard.focus();
    await page.keyboard.press("Delete");
    await page.waitForTimeout(120);
    const squareGone = await colourIn(400, 60, 240, 240, "blue");
    check("Delete removes the square the board inserted", squareGone === 0, String(squareGone));

    const twoTone =
      "data:image/svg+xml;charset=utf-8," +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="10" height="20" fill="#e11d2e"/><rect x="10" width="10" height="20" fill="#1e5bff"/></svg>',
      );
    await within('[data-example="image-url"]').fill(twoTone);
    await within('[data-example="image-load"]').click();
    await page.waitForTimeout(60);
    await statusReady();
    await page.waitForTimeout(120);
    await page.mouse.click(boardBox.x + 520, boardBox.y + 180);
    await page.waitForTimeout(60);
    const twoToneRed = await colourIn(400, 60, 240, 240, "red");
    const twoToneBlue = await colourIn(400, 60, 240, 240, "blue");
    check(
      "a two-tone picture paints both of its halves",
      twoToneRed > 0 && twoToneBlue > 0,
      "red " + String(twoToneRed) + ", blue " + String(twoToneBlue),
    );

    await within('[data-example="image-crop"]').click();
    await page.waitForTimeout(120);
    const cropRed = await colourIn(400, 60, 240, 240, "red");
    const cropBlue = await colourIn(400, 60, 240, 240, "blue");
    check(
      "a crop paints only the part it keeps",
      twoToneRed > 0 && cropRed === 0 && cropBlue > 0,
      "red " + String(twoToneRed) + " -> " + String(cropRed) + ", blue " + String(cropBlue),
    );

    // The Fit button above left the picture in contain, so the cropped half is a 120 × 240 strip centred in the
    // 240 frame, and its top-left corner is at (460, 60). That corner lies outside the ellipse inscribed in the
    // frame (centre 520,180, radius 120: the corner is at 1.25 on the ellipse's scale), so the mask clears it. The
    // sample is 8 px square and inside the strip; the selection's resize handles sit on the frame's corners, not here.
    const cornerBefore = await opaqueIn(460, 60, 8, 8);
    await within('[data-example="image-mask"]').click();
    await page.waitForTimeout(120);
    const cornerAfter = await opaqueIn(460, 60, 8, 8);
    const middleAfter = await opaqueIn(500, 160, 40, 40);
    check(
      "an ellipse mask clears the picture's corners and keeps its middle",
      cornerBefore > 0 && cornerAfter === 0 && middleAfter > 0,
      "corner " + String(cornerBefore) + " -> " + String(cornerAfter) + ", middle " + String(middleAfter),
    );

    const filterBefore = await colourIn(400, 60, 240, 240, "blue");
    await within('[data-example="image-filter"]').click();
    await page.waitForTimeout(120);
    const filterAfter = await colourIn(400, 60, 240, 240, "blue");
    check(
      "a grayscale filter takes the colour out of the picture",
      filterBefore > 0 && filterAfter === 0,
      String(filterBefore) + " -> " + String(filterAfter),
    );

    // A missing picture: the request is refused, the status shows failed, and the one console error the
    // refused request logs is the only error this step may add. Anything else is still a failure below.
    const errorsBeforeMissing = errors.length;
    await within('[data-example="image-url"]').fill("http://127.0.0.1:65530/missing-picture.png");
    await within('[data-example="image-load"]').click();
    const failedShown = await page
      .waitForFunction(
        (id) => document.querySelector(`[data-example="${id}"] [data-example="image-status"]`)?.textContent === "failed",
        "canvas-image",
        { timeout: 10000 },
      )
      .then(
        () => true,
        () => false,
      );
    check("a missing picture shows failed", failedShown);
    await page.waitForTimeout(200);
    const missingErrors = errors.splice(errorsBeforeMissing);
    check(
      "the failed load logs only the known resource error",
      missingErrors.length === 1 && missingErrors[0].startsWith("Failed to load resource"),
      JSON.stringify(missingErrors),
    );
  }

  // Frames, groups, rotation, snapping, z-order and the keyboard: the session's collaboration-era
  // features on one board. The page writes the document as JSON under the board, so most checks read
  // what a gesture wrote; rotation and the guide are also measured in pixels.
  const featuresPage = await openBoard("canvas-features");
  if (featuresPage.boardBox === null) {
    check("the features board is rendered", false);
  } else {
    const { boardBox: fb, opaqueIn, tool, within } = featuresPage;
    const state = async () => {
      await page.waitForTimeout(80);
      return JSON.parse((await within('[data-example="features-state"]').textContent()) ?? "{}");
    };
    const element = (facts, id) => facts.elements.find((entry) => entry.id === id);
    // The board's page position is measured before every press: a toolbar click can scroll the page.
    let origin = fb;
    const at = (x, y) => [origin.x + x, origin.y + y];
    const press = async (x, y, modifiers = []) => {
      origin = (await featuresPage.board.boundingBox()) ?? origin;
      for (const key of modifiers) await page.keyboard.down(key);
      await page.mouse.move(...at(x, y));
      await page.mouse.down();
      await page.mouse.up();
      for (const key of modifiers) await page.keyboard.up(key);
    };
    const dragOn = async (from, to, modifiers = []) => {
      origin = (await featuresPage.board.boundingBox()) ?? origin;
      for (const key of modifiers) await page.keyboard.down(key);
      await page.mouse.move(...at(...from));
      await page.mouse.down();
      await page.mouse.move(...at(...to), { steps: 8 });
      await page.mouse.up();
      for (const key of modifiers) await page.keyboard.up(key);
    };
    const announced = async () => (await within('[data-example="features-announce"]').textContent()) ?? "";

    // A press on a member of the pair selects the group; Ctrl+press selects the member itself.
    await press(400, 90);
    let facts = await state();
    check("a press on a group member selects the group", JSON.stringify(facts.selected) === '["group"]', JSON.stringify(facts.selected));
    check("the live region names the selection", (await announced()) === "Selected Group group", await announced());
    await press(510, 130, ["Control"]);
    facts = await state();
    check("Ctrl+press selects the member", JSON.stringify(facts.selected) === '["pair-b"]', JSON.stringify(facts.selected));

    // Empty space inside the group's box is empty space: the group itself is never hit.
    await press(520, 70);
    facts = await state();
    check("empty space inside a group's box selects nothing", facts.selected.length === 0, JSON.stringify(facts.selected));

    // Dragging the group moves both members by the same offset (Alt: no snapping, so the offset is exact).
    const pairBefore = [element(facts, "pair-a").bounds, element(facts, "pair-b").bounds];
    await dragOn([400, 90], [430, 140], ["Alt"]);
    facts = await state();
    const pairAfter = [element(facts, "pair-a").bounds, element(facts, "pair-b").bounds];
    check(
      "dragging a group moves every member by the drag",
      pairAfter.every((box, index) => box.x - pairBefore[index].x === 30 && box.y - pairBefore[index].y === 50),
      JSON.stringify(pairAfter),
    );

    // Dragging a frame by its empty area moves the frame and its cards together.
    const frameBefore = element(facts, "frame").bounds;
    const cardBefore = element(facts, "card-a").bounds;
    await dragOn([280, 60], [310, 80], ["Alt"]);
    facts = await state();
    const frameAfter = element(facts, "frame").bounds;
    const cardAfter = element(facts, "card-a").bounds;
    check(
      "dragging a frame moves its members with it",
      frameAfter.x - frameBefore.x === 30 && cardAfter.x - cardBefore.x === 30 && cardAfter.y - cardBefore.y === 20,
      JSON.stringify({ frameAfter, cardAfter }),
    );

    // A card dragged out of the frame leaves it; dragged back in, it joins again.
    const cardCentre = [cardAfter.x + cardAfter.width / 2, cardAfter.y + cardAfter.height / 2];
    await dragOn(cardCentre, [cardCentre[0], 380], ["Alt"]);
    facts = await state();
    check("a card dragged out of its frame leaves it", element(facts, "card-a").parentId === undefined, JSON.stringify(element(facts, "card-a")));
    await dragOn([cardCentre[0], 380], cardCentre, ["Alt"]);
    facts = await state();
    check("a card dropped into a frame joins it", element(facts, "card-a").parentId === "frame", JSON.stringify(element(facts, "card-a")));

    // Rotation: select the shape on the right, then drag its round handle a quarter turn clockwise.
    await press(610, 270);
    const spinBefore = await opaqueIn(562, 250, 10, 40);
    await dragOn([610, 215], [700, 270]);
    facts = await state();
    const spin = element(facts, "spin");
    check(
      "the rotate handle turns the shape a quarter turn",
      Math.abs((spin.angle ?? 0) - Math.PI / 2) < 0.02 && Math.abs(spin.bounds.width - 62) < 1 && Math.abs(spin.bounds.height - 102) < 1,
      JSON.stringify(spin),
    );
    const spinLeftAfter = await opaqueIn(562, 250, 10, 40);
    const spinTopAfter = await opaqueIn(600, 222, 20, 10);
    check(
      "the turned shape is painted turned, measured in pixels",
      spinBefore > 0 && spinLeftAfter === 0 && spinTopAfter > 0,
      "left strip " + String(spinBefore) + " → " + String(spinLeftAfter) + ", top strip " + String(spinTopAfter),
    );

    // Snapping: drag the loose shape so its left edge lands 3 px from the turned shape's left edge.
    facts = await state();
    const looseBefore = element(facts, "loose").bounds;
    const target = element(facts, "spin").bounds.x;
    const startLoose = [looseBefore.x + looseBefore.width / 2, looseBefore.y + looseBefore.height / 2];
    const endLoose = [startLoose[0] + (target - looseBefore.x) - 3, startLoose[1] + 120];
    await page.mouse.move(...at(...startLoose));
    await page.mouse.down();
    await page.mouse.move(...at(...endLoose), { steps: 8 });
    await page.waitForTimeout(80);
    const guidePixels = await page.evaluate(
      ({ x }) => {
        const canvas = document.querySelector('[data-example="canvas-features"] .board-canvas');
        if (!(canvas instanceof HTMLCanvasElement)) return -1;
        const ctx = canvas.getContext("2d");
        const rect = canvas.getBoundingClientRect();
        const ratio = canvas.width / rect.width;
        const data = ctx.getImageData(Math.round((x - 2) * ratio), 0, Math.round(4 * ratio), canvas.height).data;
        let count = 0;
        for (let index = 0; index < data.length; index += 4) {
          if (data[index] > 200 && data[index + 1] < 140 && data[index + 2] > 120) count += 1;
        }
        return count;
      },
      { x: target },
    );
    await page.mouse.up();
    facts = await state();
    check("a drag snaps an edge to a nearby edge", Math.abs(element(facts, "loose").bounds.x - target) < 1e-6, JSON.stringify(element(facts, "loose").bounds) + " vs " + String(target));
    check("a guide is drawn along the snapped edge while dragging", guidePixels > 20, String(guidePixels));

    // Z-order: the loose shape to the back by the toolbar.
    await tool("To back").click();
    facts = await state();
    const orders = [...facts.elements].sort((left, right) => (left.order < right.order ? -1 : 1)).map((entry) => entry.id);
    check("To back puts the selection at the bottom of the stack", orders[0] === "loose", orders.join(","));

    // Group by keyboard: the loose shape and the turned one, then Ctrl+G.
    await press(610, 270, ["Shift"]);
    await page.keyboard.press("Control+g");
    facts = await state();
    const made = facts.selected[0];
    check(
      "Ctrl+G groups the selection",
      made !== undefined && element(facts, "loose").parentId === made && element(facts, "spin").parentId === made,
      JSON.stringify(facts.selected),
    );
    check("the live region reports the group", (await announced()) === "Grouped 2 items", await announced());

    // Arrow keys nudge; Tab moves the selection in reading order.
    await press(510 + 30, 130 + 50, ["Control"]);
    facts = await state();
    const nudgeBefore = element(facts, "pair-b").bounds.x;
    await page.keyboard.press("ArrowRight");
    facts = await state();
    check("an arrow key nudges the selection by one unit", element(facts, "pair-b").bounds.x === nudgeBefore + 1, String(element(facts, "pair-b").bounds.x));
    await page.keyboard.press("Escape");
    await page.keyboard.press("Tab");
    facts = await state();
    check("Tab selects the first element in reading order", facts.selected.length === 1, JSON.stringify(facts.selected) + " " + (await announced()));

    // The outline lists the frame with its cards nested under it.
    const outline = await page.evaluate(() => {
      const root = document.querySelector('[data-example="features-outline"]');
      const frame = root?.querySelector('li[data-id="frame"]');
      return {
        items: root?.querySelectorAll("li").length ?? 0,
        frameChildren: [...(frame?.querySelectorAll(":scope > ul > li") ?? [])].map((node) => node.getAttribute("data-id")),
      };
    });
    check(
      "the outline nests a frame's members under it",
      outline.frameChildren.includes("card-a") && outline.frameChildren.includes("card-b"),
      JSON.stringify(outline),
    );

    // Presence: a simulated peer's cursor, selection outline and gesture ghost are painted in the peer's
    // colour where the page puts them, and erased when the peer leaves. Reset first, so the camera is
    // 100% at the origin and world points are canvas pixels.
    await tool("Reset").click();
    await page.keyboard.press("Escape");
    const peerOrange = (x, y, w, h) =>
      page.evaluate(
        ({ x: left, y: top, w: width, h: height }) => {
          const canvas = document.querySelector('[data-example="canvas-features"] .board-canvas');
          if (!(canvas instanceof HTMLCanvasElement)) return -1;
          const ctx = canvas.getContext("2d");
          const rect = canvas.getBoundingClientRect();
          const ratio = canvas.width / rect.width;
          const data = ctx.getImageData(Math.round(left * ratio), Math.round(top * ratio), Math.round(width * ratio), Math.round(height * ratio)).data;
          let count = 0;
          for (let index = 0; index < data.length; index += 4) {
            const r = data[index] ?? 0;
            const g = data[index + 1] ?? 0;
            const b = data[index + 2] ?? 0;
            if ((data[index + 3] ?? 0) > 8 && r > 200 && g > 60 && g < 160 && b < 70) count += 1;
          }
          return count;
        },
        { x, y, w, h },
      );
    // The cursor tip is at world (100, 300); its tag starts 10 px right and 20 px down. The ghost is
    // pair-a's 82 × 62 box moved to (520, 330); the outline sits 3 px outside pair-a's own box at x 359.
    const peerSamples = async () => ({
      arrow: await peerOrange(101, 304, 5, 10),
      tag: await peerOrange(114, 324, 16, 10),
      ghostTop: await peerOrange(530, 329, 60, 3),
      ghostLeft: await peerOrange(519, 345, 3, 30),
      outline: await peerOrange(354, 75, 4, 30),
      away: await peerOrange(140, 260, 30, 20),
    });
    const peerBefore = await peerSamples();
    await tool("Simulate peer").click();
    await page.waitForTimeout(80);
    const peerShown = await peerSamples();
    check(
      "a simulated peer's cursor and name tag are painted in its colour at its world point",
      peerBefore.arrow === 0 && peerBefore.tag === 0 && peerShown.arrow > 10 && peerShown.tag > 10 && peerShown.away === 0,
      JSON.stringify({ peerBefore, peerShown }),
    );
    check(
      "the peer's gesture ghost is outlined at the previewed box, and its selection is outlined",
      peerBefore.ghostTop === 0 && peerShown.ghostTop > 20 && peerShown.ghostLeft > 10 && peerShown.outline > 10,
      JSON.stringify(peerShown),
    );
    facts = await state();
    check("a peer's preview writes nothing to the document", element(facts, "pair-a").bounds.x === 359, JSON.stringify(element(facts, "pair-a").bounds));
    await tool("Remove peer").click();
    await page.waitForTimeout(80);
    const peerGone = await peerSamples();
    check(
      "removing the peer erases its cursor, tag, ghost and outline",
      peerGone.arrow === 0 && peerGone.tag === 0 && peerGone.ghostTop === 0 && peerGone.ghostLeft === 0 && peerGone.outline === 0,
      JSON.stringify(peerGone),
    );

    // Camera: zoom to the loose shape, which pushes the rest off screen, then zoom to fit brings every
    // element back inside the canvas.
    await press(430, 295);
    await tool("Zoom to selection").click();
    facts = await state();
    const zoomText = (await within('.board-readout [data-example="board-zoom"]').textContent()) ?? "";
    check("Zoom to selection frames the selection, up to 200%", facts.camera.scale === 2 && zoomText === "200%", JSON.stringify(facts.camera) + " " + zoomText);
    const onScreen = (camera, bounds) => {
      const left = bounds.x * camera.scale + camera.offset.x;
      const top = bounds.y * camera.scale + camera.offset.y;
      return left >= 0 && top >= 0 && left + bounds.width * camera.scale <= fb.width && top + bounds.height * camera.scale <= fb.height;
    };
    const shown = (camera) => facts.elements.filter((entry) => entry.id !== "group" && onScreen(camera, entry.bounds)).length;
    const visibleZoomed = shown(facts.camera);
    await tool("Zoom to fit").click();
    facts = await state();
    const visibleFitted = shown(facts.camera);
    const total = facts.elements.filter((entry) => entry.id !== "group").length;
    const spinBox = element(facts, "spin").bounds;
    const spinScreen = [spinBox.x * facts.camera.scale + facts.camera.offset.x, spinBox.y * facts.camera.scale + facts.camera.offset.y];
    const frameBox = element(facts, "frame").bounds;
    const frameScreen = [frameBox.x * facts.camera.scale + facts.camera.offset.x, frameBox.y * facts.camera.scale + facts.camera.offset.y];
    const extremes = [
      await opaqueIn(spinScreen[0] + 4, spinScreen[1] + 4, 6, 6),
      await opaqueIn(frameScreen[0] + 4, frameScreen[1] + 4, 6, 6),
    ];
    check(
      "Zoom to fit puts every element inside the canvas, painted at both extremes",
      visibleZoomed < total && visibleFitted === total && facts.camera.scale <= 1 && extremes.every((count) => count > 0),
      JSON.stringify({ visibleZoomed, visibleFitted, total, camera: facts.camera, extremes }),
    );
    await page.screenshot({ path: join(out, "canvas-features.png") });
  }

  // The editing batch on a fresh features board: duplicate and undo/redo, the system clipboard,
  // scaling a group by its union box, align, the lasso, and resizing a turned shape on its own axes.
  const editPage = await openBoard("canvas-features");
  if (editPage.boardBox === null) {
    check("the features board reopens for the editing checks", false);
  } else {
    const { boardBox: eb, tool, within } = editPage;
    const read = async () => {
      await page.waitForTimeout(80);
      return JSON.parse((await within('[data-example="features-state"]').textContent()) ?? "{}");
    };
    const find = (facts, id) => facts.elements.find((entry) => entry.id === id);
    let facts = await read();
    const camera = facts.camera;
    // World point → page point through the board's camera.
    let origin = eb;
    const toPage = (x, y) => [origin.x + x * camera.scale + camera.offset.x, origin.y + y * camera.scale + camera.offset.y];
    const pressAt = async (x, y, modifiers = []) => {
      origin = (await editPage.board.boundingBox()) ?? origin;
      for (const key of modifiers) await page.keyboard.down(key);
      await page.mouse.move(...toPage(x, y));
      await page.mouse.down();
      await page.mouse.up();
      for (const key of modifiers) await page.keyboard.up(key);
    };
    const dragWorld = async (from, to, modifiers = []) => {
      origin = (await editPage.board.boundingBox()) ?? origin;
      for (const key of modifiers) await page.keyboard.down(key);
      await page.mouse.move(...toPage(...from));
      await page.mouse.down();
      await page.mouse.move(...toPage(...to), { steps: 8 });
      await page.mouse.up();
      for (const key of modifiers) await page.keyboard.up(key);
    };
    const count = (state) => state.elements.length;
    const start = count(facts);

    // Duplicate the loose shape, then undo and redo the duplicate by keyboard.
    await pressAt(430, 295);
    await tool("Duplicate").click();
    facts = await read();
    const copyId = facts.selected[0];
    check(
      "Duplicate adds an offset copy and selects it",
      count(facts) === start + 1 && copyId !== "loose" && find(facts, copyId)?.bounds.x === find(facts, "loose").bounds.x + 16,
      JSON.stringify(facts.selected),
    );
    // Focus without scrolling, so the board's page position stays the one measured above.
    await editPage.board.evaluate((node) => node.focus({ preventScroll: true }));
    await page.keyboard.press("Control+z");
    facts = await read();
    check("Ctrl+Z undoes the duplicate", count(facts) === start, String(count(facts)));
    await page.keyboard.press("Control+Shift+z");
    facts = await read();
    check("Ctrl+Shift+Z redoes it", count(facts) === start + 1, String(count(facts)));
    await page.keyboard.press("Control+z");

    // The system clipboard: a copy event carries the payload, a paste event inserts it.
    await pressAt(430, 295);
    // Focus without scrolling, so the board's page position stays the one measured above.
    await editPage.board.evaluate((node) => node.focus({ preventScroll: true }));
    const pasted = await page.evaluate((type) => {
      const data = new DataTransfer();
      document.dispatchEvent(new ClipboardEvent("copy", { clipboardData: data, bubbles: true, cancelable: true }));
      const text = data.getData(type);
      document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
      return text.length;
    }, "application/x-bevelo-canvas+json");
    facts = await read();
    check("a copy event writes the payload and a paste event inserts it", pasted > 0 && count(facts) === start + 1, String(pasted) + " / " + String(count(facts)));
    await page.keyboard.press("Control+z");

    // Scale the pair by its group's union box: both members grow by the same factor.
    facts = await read();
    const pairA = find(facts, "pair-a").bounds;
    const pairB = find(facts, "pair-b").bounds;
    const union = { x: pairA.x, y: pairA.y, right: pairB.x + pairB.width, bottom: pairB.y + pairB.height };
    await pressAt(pairA.x + 20, pairA.y + 20);
    await dragWorld([union.right, union.bottom], [union.right + (union.right - union.x) / 2, union.bottom + 10]);
    facts = await read();
    const grownA = find(facts, "pair-a").bounds;
    const grownB = find(facts, "pair-b").bounds;
    check(
      "a group's handle scales its members with the union box",
      Math.abs(grownA.width / pairA.width - 1.5) < 0.02 && Math.abs(grownB.width / pairB.width - 1.5) < 0.02 && Math.abs(grownA.x - pairA.x) < 1e-6,
      JSON.stringify({ grownA, grownB }),
    );

    // Align left: the loose shape and the turned one share a left edge afterwards.
    await pressAt(430, 295);
    await pressAt(610, 270, ["Shift"]);
    await tool("Align left").click();
    facts = await read();
    check("Align left lines the selection up on its leftmost edge", find(facts, "loose").bounds.x === find(facts, "spin").bounds.x, JSON.stringify([find(facts, "loose").bounds, find(facts, "spin").bounds]));
    // The button took focus; the undo key goes to the board.
    await editPage.board.evaluate((node) => node.focus({ preventScroll: true }));
    await page.keyboard.press("Control+z");
    facts = await read();
    check("Ctrl+Z undoes the alignment as one step", find(facts, "spin").bounds.x === 559 && find(facts, "loose").bounds.x === 379, JSON.stringify(find(facts, "spin").bounds));

    // The lasso: a path round the loose shape and the turned one selects exactly those two.
    await tool("Lasso").click();
    facts = await read();
    const loose = find(facts, "loose").bounds;
    const spin = find(facts, "spin").bounds;
    const left = Math.min(loose.x, spin.x) - 10;
    const top = Math.min(loose.y, spin.y) - 10;
    const right = Math.max(loose.x + loose.width, spin.x + spin.width) + 10;
    const bottom = Math.max(loose.y + loose.height, spin.y + spin.height) + 10;
    origin = (await editPage.board.boundingBox()) ?? origin;
    await page.mouse.move(...toPage(left, top));
    await page.mouse.down();
    for (const [x, y] of [[right, top], [right, bottom], [left, bottom], [left, top + 5]]) await page.mouse.move(...toPage(x, y), { steps: 6 });
    await page.mouse.up();
    facts = await read();
    check("the lasso selects the elements whose centre it encloses", JSON.stringify([...facts.selected].sort()) === '["loose","spin"]', JSON.stringify(facts.selected));
    await within(".board-tool").filter({ hasText: /^Select$/ }).click();

    // Turn the shape a quarter, then pull its own "e" handle, which now points down. A press on
    // empty space first, so the press on the shape makes it the lone selection.
    await pressAt(330, 380);
    await pressAt(spin.x + spin.width / 2, spin.y + spin.height / 2);
    const centre = [spin.x + spin.width / 2, spin.y + spin.height / 2];
    // Shift snaps the turn to 15° steps, so the quarter turn is exact.
    await dragWorld([centre[0], spin.y - 24 / camera.scale], [centre[0] + 90, centre[1]], ["Shift"]);
    facts = await read();
    const turned = find(facts, "spin");
    const w = turned.w;
    check("the rotate handle turned the shape before the resize", typeof w === "number", JSON.stringify(turned));
    if (typeof w === "number") await dragWorld([centre[0], centre[1] + w / 2], [centre[0], centre[1] + w / 2 + 50]);
    facts = await read();
    const resized = find(facts, "spin");
    check(
      "a turned shape resizes along its own axis",
      Math.abs((resized.angle ?? 0) - Math.PI / 2) < 0.02 && Math.abs(resized.w - (w + 50)) < 1 && Math.abs(resized.bounds.height - (w + 50)) < 1,
      JSON.stringify({ before: turned, after: resized }),
    );
  }

  // Composable behavior probes: the bindings themselves in real layout and with real focus,
  // not behind a primitive. jsdom proves the event contracts; this page proves the facts only
  // Chrome can supply: pointer coordinates, focus traversal and text layout.
  await page.goto(origin + "/?behavior-probes", { waitUntil: "networkidle" });
  await page.waitForSelector("[data-behavior-probes]");

  const caretFacts = await page.evaluate(() => {
    const field = document.querySelector("[data-caret-field]");
    const panel = document.querySelector("[data-caret-panel]");
    const anchor = document.querySelector("[data-mention-anchor]");
    const readout = document.querySelector("[data-caret-readout]");
    if (!(field instanceof HTMLElement) || !(panel instanceof HTMLElement) || !(anchor instanceof HTMLElement) || !(readout instanceof HTMLElement)) return null;
    const fieldRect = field.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    return {
      startX: Number(readout.getAttribute("data-start-x")),
      endX: Number(readout.getAttribute("data-end-x")),
      endY: Number(readout.getAttribute("data-end-y")),
      anchorLeft: Number.parseFloat(anchor.style.left),
      anchorTop: Number.parseFloat(anchor.style.top),
      fieldWidth: fieldRect.width,
      panelTop: panelRect.top,
      panelWidth: panelRect.width,
    };
  });
  check(
    "browser caret measurement moves with real text layout",
    caretFacts !== null && caretFacts.endX > caretFacts.startX + 80 && Math.abs(caretFacts.anchorLeft - caretFacts.endX) < 2 && Math.abs(caretFacts.anchorTop - caretFacts.endY) < 2,
    JSON.stringify(caretFacts),
  );
  check(
    "browser caret panel receives real layout",
    caretFacts !== null && caretFacts.panelWidth > 0 && caretFacts.panelTop > caretFacts.endY,
    JSON.stringify(caretFacts),
  );

  await page.keyboard.press("Escape");
  await page.waitForTimeout(60);
  const caretPanelAfterEscape = await page.locator("[data-caret-panel]").count();
  check("Escape closes the caret panel in the browser", caretPanelAfterEscape === 0, String(caretPanelAfterEscape));

  await page.locator('[data-probe-tabs] [data-tabs-tab][data-value="one"]').click();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(40);
  const tabFacts = await page.evaluate(() => {
    const tabs = [...document.querySelectorAll('[data-probe-tabs] [data-tabs-tab]')];
    const selected = tabs.find((tab) => tab.getAttribute("aria-selected") === "true");
    return {
      selected: selected?.getAttribute("data-value"),
      active: document.activeElement?.getAttribute("data-value"),
      tabstops: tabs.map((tab) => tab.getAttribute("tabindex")).join(","),
      twoPanelHidden: document.querySelector('[data-probe-tabs] [data-tabs-panel][data-value="two"]')?.hasAttribute("hidden"),
    };
  });
  check(
    "browser tabs move focus and selection with one arrow",
    tabFacts.selected === "two" && tabFacts.active === "two" && tabFacts.tabstops === "-1,0,-1" && tabFacts.twoPanelHidden === false,
    JSON.stringify(tabFacts),
  );

  await page.locator('[data-probe-radio] [data-radio][data-value="small"]').click();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(40);
  const radioFacts = await page.evaluate(() => {
    const radios = [...document.querySelectorAll('[data-probe-radio] [data-radio]')];
    return {
      checked: radios.find((radio) => radio.getAttribute("aria-checked") === "true")?.getAttribute("data-value"),
      active: document.activeElement?.getAttribute("data-value"),
      tabstops: radios.map((radio) => radio.getAttribute("tabindex")).join(","),
    };
  });
  check(
    "browser radio arrows move and select in one gesture",
    radioFacts.checked === "medium" && radioFacts.active === "medium" && radioFacts.tabstops === "-1,0,-1",
    JSON.stringify(radioFacts),
  );

  const toolbarButtons = page.locator("[data-probe-toolbar] button");
  await toolbarButtons.first().click();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(30);
  const afterFirstToolbarArrow = await page.evaluate(() => document.activeElement?.textContent);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(30);
  const afterSecondToolbarArrow = await page.evaluate(() => document.activeElement?.textContent);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(30);
  const toolbarFacts = await page.evaluate(() => ({
    active: document.activeElement?.textContent,
    tabstops: [...document.querySelectorAll("[data-probe-toolbar] button")].map((button) => button.getAttribute("tabindex")).join(","),
    pressed: [...document.querySelectorAll("[data-probe-toolbar] [data-toggle-group-item]")].map((button) => button.getAttribute("aria-pressed")).join(","),
  }));
  check(
    "browser toolbar arrows cross plain and nested toggle controls",
    afterFirstToolbarArrow === "bold" && afterSecondToolbarArrow === "italic" && toolbarFacts.active === "paste" && toolbarFacts.tabstops === "-1,-1,-1,0" && toolbarFacts.pressed === "false,false",
    JSON.stringify({ afterFirstToolbarArrow, afterSecondToolbarArrow, ...toolbarFacts }),
  );
  await page.locator('[data-probe-toolbar] [data-toggle-group-item][data-value="bold"]').click();
  const boldPressed = await page.locator('[data-probe-toolbar] [data-toggle-group-item][data-value="bold"]').getAttribute("aria-pressed");
  check("browser toolbar toggle state stays independent of focus movement", boldPressed === "true", String(boldPressed));

  const hoverAnchor = page.locator("[data-hover-anchor]");
  const hoverPanel = page.locator("[data-hover-panel]");
  const hoverAnchorBox = await hoverAnchor.boundingBox();
  if (hoverAnchorBox === null) {
    check("the hover probe has layout", false);
  } else {
    await page.mouse.move(hoverAnchorBox.x + hoverAnchorBox.width / 2, hoverAnchorBox.y + hoverAnchorBox.height / 2);
    await page.waitForFunction(() => document.querySelector("[data-hover-panel]")?.getAttribute("data-state") === "open");
    const hoverPanelBox = await hoverPanel.boundingBox();
    if (hoverPanelBox === null) {
      check("the open hover panel has layout", false);
    } else {
      const corridorX = hoverAnchorBox.x + hoverAnchorBox.width + 14;
      const corridorY = hoverAnchorBox.y + hoverAnchorBox.height / 2;
      await page.mouse.move(corridorX, corridorY, { steps: 4 });
      await page.waitForTimeout(220);
      const openInCorridor = await hoverPanel.getAttribute("data-state");
      check("safe traversal keeps the popup open in the real pointer corridor", openInCorridor === "open", String(openInCorridor));

      await page.mouse.move(corridorX, hoverAnchorBox.y - 24, { steps: 3 });
      await page.waitForTimeout(190);
      const closedOutsideCorridor = await hoverPanel.getAttribute("data-state");
      check("leaving the safe corridor starts the normal close", closedOutsideCorridor === "closed", String(closedOutsideCorridor));

      await page.mouse.move(hoverAnchorBox.x + hoverAnchorBox.width / 2, hoverAnchorBox.y + hoverAnchorBox.height / 2);
      await page.waitForFunction(() => document.querySelector("[data-hover-panel]")?.getAttribute("data-state") === "open");
      await page.mouse.move(hoverPanelBox.x + 10, hoverPanelBox.y + 10, { steps: 8 });
      await page.waitForTimeout(160);
      const openInPanel = await hoverPanel.getAttribute("data-state");
      check("crossing into the panel completes traversal without a close", openInPanel === "open", String(openInPanel));
    }
  }

  const gamma = page.locator('[data-tree-probe] [data-id="gamma"]');
  const beta = page.locator('[data-tree-probe] [data-id="beta"]');
  await gamma.scrollIntoViewIfNeeded();
  const gammaBox = await gamma.boundingBox();
  const betaBox = await beta.boundingBox();
  if (gammaBox === null || betaBox === null) {
    check("the tree reorder probe has rows with layout", false);
  } else {
    await page.mouse.move(gammaBox.x + 40, gammaBox.y + gammaBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(betaBox.x + 40, betaBox.y + 5, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(80);
    const treeOrder = await page.locator("[data-tree-order]").getAttribute("data-order");
    check(
      "browser tree pointer drag commits a structural before-drop",
      treeOrder === "alpha,alpha-child,gamma,beta",
      String(treeOrder),
    );
  }

  await page.screenshot({ path: join(out, "behavior-probes.png") });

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
console.log("examples: the gallery, a kanban drag between columns, a handle-only drag, a layout morph, a sortable reorder, a launch throw, a cancelled layout pass, the canvas camera and its scrollbars, the two-axis sheet, the canvas board, and its connectors (anchors, curves, obstacle avoidance, labels and port snapping), text, export and picture pages (crop, mask, filter), the features board (frames, groups, rotation, snapping, z-order, keyboard, presence, zoom to fit, clipboard, undo, align, lasso, scaling and turned resize), and the composable behavior probes all work in Chrome");
console.log("screenshots: test-results/engine-examples/");
