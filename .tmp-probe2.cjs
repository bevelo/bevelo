
const { chromium } = require("playwright");

async function drag(page, locator, dx, dy, readMid) {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("no box");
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
  if (readMid) mid = await page.evaluate((sel) => document.querySelector(sel)?.textContent ?? null, readMid);
  await page.mouse.up();
  await page.waitForTimeout(450);
  return mid;
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1000, height: 820 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  const scenario = process.argv[2];
  const read = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);

  if (scenario === "multi") {
    await page.goto("http://localhost:5391/dnd-tmp.html?id=dnd-multi-select");
    await page.waitForTimeout(600);
    const rows = page.locator('[data-slot="row"]');
    await rows.nth(2).click({ modifiers: ["Shift"] });
    await rows.nth(3).click({ modifiers: ["Shift"] });
    await page.waitForTimeout(150);
    console.log("after shift clicks:", await read('[data-slot="readout"]'));
    const selected = await page.evaluate(() => Array.from(document.querySelectorAll('[data-slot="row"][data-selected]')).map((el) => el.getAttribute("data-id")));
    console.log("selected:", JSON.stringify(selected));
    const mid = await drag(page, rows.first(), 0, 170, '[data-slot="readout"]');
    console.log("mid:", mid);
    console.log("after:", await read('[data-slot="readout"]'));
    console.log("order:", JSON.stringify(await page.evaluate(() => Array.from(document.querySelectorAll('[data-slot="row"]')).map((el) => el.getAttribute("data-id")))));
    console.log("still selected:", JSON.stringify(await page.evaluate(() => Array.from(document.querySelectorAll('[data-slot="row"][data-selected]')).map((el) => el.getAttribute("data-id")))));
    await page.screenshot({ path: "/tmp/multi.png" });
  }

  if (scenario === "keyboard") {
    await page.goto("http://localhost:5391/dnd-tmp.html?id=dnd-keyboard");
    await page.waitForTimeout(600);
    await page.locator('[data-slot="row"]').first().focus();
    await page.keyboard.press("Space");
    await page.waitForTimeout(250);
    console.log("lifted:", JSON.stringify(await read('[data-slot="announce"]')));
    console.log("readout:", await read('[data-slot="readout"]'));
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(400);
    console.log("moved:", JSON.stringify(await read('[data-slot="announce"]')));
    console.log("readout:", await read('[data-slot="readout"]'));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    console.log("cancelled:", JSON.stringify(await read('[data-slot="announce"]')));
    console.log("order after cancel:", JSON.stringify(await page.evaluate(() => Array.from(document.querySelectorAll('[data-slot="row"]')).map((el) => el.getAttribute("data-id")))));
    await page.keyboard.press("Space");
    await page.waitForTimeout(200);
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(300);
    await page.keyboard.press("Space");
    await page.waitForTimeout(400);
    console.log("dropped:", JSON.stringify(await read('[data-slot="announce"]')));
    console.log("order after drop:", JSON.stringify(await page.evaluate(() => Array.from(document.querySelectorAll('[data-slot="row"]')).map((el) => el.getAttribute("data-id")))));
    await page.screenshot({ path: "/tmp/keyboard.png" });
  }

  if (scenario === "modifiers") {
    await page.goto("http://localhost:5391/dnd-tmp.html?id=dnd-modifiers");
    await page.waitForTimeout(600);
    const card = page.locator('[data-slot="card"]');
    const cell = await page.locator('[data-slot="viewport"]').boundingBox();
    console.log("free mid:", await drag(page, card, 140, 60, '[data-slot="readout"]'));
    await page.locator('[data-slot="toggle"]', { hasText: "x locked" }).click();
    await page.waitForTimeout(150);
    console.log("x locked mid:", await drag(page, card, 120, 70, '[data-slot="readout"]'));
    await page.locator('[data-slot="toggle"]', { hasText: "Free of the cell" }).click();
    await page.waitForTimeout(150);
    const mid = await drag(page, card, 320, 40, '[data-slot="readout"]');
    console.log("bounded mid:", mid);
    const cardBox = await card.boundingBox();
    console.log("cell:", JSON.stringify(cell), "card:", JSON.stringify(cardBox));
    await page.screenshot({ path: "/tmp/modifiers.png" });
  }

  console.log("errors:", JSON.stringify(errors));
  await browser.close();
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
