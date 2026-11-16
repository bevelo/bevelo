
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1000, height: 820 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  const read = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);
  const scenario = process.argv[2];

  async function drag(page, locator, dx, dy, readMid) {
    const box = await locator.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(50);
    for (let i = 1; i <= 20; i += 1) {
      await page.mouse.move(x + (dx * i) / 20, y + (dy * i) / 20);
      await page.waitForTimeout(10);
    }
    let mid = null;
    if (readMid) mid = await read(readMid);
    await page.mouse.up();
    return mid;
  }

  if (scenario === "modifiers") {
    await page.goto("http://localhost:5391/dnd-tmp.html?id=dnd-modifiers");
    await page.waitForTimeout(600);
    const card = page.locator('[data-slot="card"]');
    const cell = await page.locator('[data-slot="viewport"]').boundingBox();
    console.log("bound cell:", JSON.stringify(cell));
    console.log("free mid:", await drag(page, card, 140, 60, '[data-slot="readout"]'));
    await page.waitForTimeout(400);
    const freeBox = await card.boundingBox();
    console.log("free card right:", Math.round(freeBox.x + freeBox.width), "cell right:", Math.round(cell.x + cell.width));
    await page.waitForTimeout(400);

    await page.locator('[data-slot="toggle"]', { hasText: "Bound to the cell" }).click();
    await page.waitForTimeout(200);
    console.log("bounded mid:", await drag(page, card, 320, 60, '[data-slot="readout"]'));
    await page.waitForTimeout(400);
    const boundedBox = await card.boundingBox();
    console.log("bounded card:", JSON.stringify({ x: Math.round(boundedBox.x), y: Math.round(boundedBox.y), right: Math.round(boundedBox.x + boundedBox.width), bottom: Math.round(boundedBox.y + boundedBox.height) }));
    console.log("inside cell:", boundedBox.x >= cell.x - 1 && boundedBox.x + boundedBox.width <= cell.x + cell.width + 1 && boundedBox.y >= cell.y - 1 && boundedBox.y + boundedBox.height <= cell.y + cell.height + 1);
    await page.screenshot({ path: "/tmp/modifiers2.png" });
  }

  if (scenario === "overlay") {
    await page.goto("http://localhost:5391/dnd-tmp.html?id=dnd-overlay");
    await page.waitForTimeout(600);
    const row = page.locator('[data-slot="row"]').first();
    const rowBox = await row.boundingBox();
    const x = rowBox.x + rowBox.width / 2;
    const y = rowBox.y + rowBox.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 16; i += 1) { await page.mouse.move(x, y + (150 * i) / 16); await page.waitForTimeout(10); }
    const midOverlay = await page.locator('[data-slot="overlay"]').boundingBox();
    console.log("overlay mid:", JSON.stringify({ x: Math.round(midOverlay.x), y: Math.round(midOverlay.y) }));
    console.log("pointer mid:", Math.round(x), Math.round(y + 150));
    await page.mouse.up();
    await page.waitForTimeout(60);
    const early = await page.locator('[data-slot="overlay"]').boundingBox();
    console.log("overlay 60ms after release:", early === null ? null : JSON.stringify({ x: Math.round(early.x), y: Math.round(early.y) }));
    await page.waitForTimeout(600);
    const late = await page.locator('[data-slot="overlay"]').count();
    console.log("overlay after settle count:", late);
    console.log("readout:", await read('[data-slot="readout"]'));
    console.log("order:", JSON.stringify(await page.evaluate(() => Array.from(document.querySelectorAll('[data-slot="row"]')).map((el) => el.getAttribute("data-id")))));
  }

  console.log("errors:", JSON.stringify(errors));
  await browser.close();
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
