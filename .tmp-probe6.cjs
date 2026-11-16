
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1000, height: 820 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  const read = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);
  async function dragMeasure(dx, dy) {
    const card = page.locator('[data-slot="card"]');
    const box = await card.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(40);
    for (let i = 1; i <= 20; i += 1) { await page.mouse.move(x + (dx * i) / 20, y + (dy * i) / 20); await page.waitForTimeout(10); }
    const mid = await read('[data-slot="readout"]');
    const cardBox = await card.boundingBox();
    await page.mouse.up();
    await page.waitForTimeout(500);
    return { mid, box: { x: Math.round(cardBox.x), y: Math.round(cardBox.y), right: Math.round(cardBox.x + cardBox.width) } };
  }
  await page.goto("http://localhost:5391/dnd-tmp.html?id=dnd-modifiers");
  await page.waitForTimeout(600);
  const cell = await page.locator('[data-slot="viewport"]').boundingBox();
  console.log("cell:", JSON.stringify({ left: Math.round(cell.x), right: Math.round(cell.x + cell.width), top: Math.round(cell.y), bottom: Math.round(cell.y + cell.height) }));
  console.log("free:", JSON.stringify(await dragMeasure(140, 60)));
  await page.locator('[data-slot="toggle"]', { hasText: "x locked" }).click();
  await page.waitForTimeout(200);
  console.log("x locked:", JSON.stringify(await dragMeasure(120, 70)));
  await page.locator('[data-slot="toggle"]', { hasText: "Free" }).click();
  await page.locator('[data-slot="toggle"]', { hasText: "Bound to the cell" }).click();
  await page.waitForTimeout(200);
  console.log("bounded:", JSON.stringify(await dragMeasure(320, 120)));
  console.log("errors:", JSON.stringify(errors));
  await page.screenshot({ path: "/tmp/modifiers3.png" });
  await browser.close();
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
