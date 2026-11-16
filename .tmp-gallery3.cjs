
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  const read = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);

  await page.goto("http://localhost:5391/?experiments&experiment=dnd-cross-list");
  await page.waitForTimeout(800);
  const card = page.locator('[data-card="Search filters"]');
  const box = await card.boundingBox();
  const done = await page.locator('[data-list="done"]').boundingBox();
  console.log("card box:", JSON.stringify(box), "done box:", JSON.stringify(done));
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 20; i += 1) { await page.mouse.move(x + (300 * i) / 20, y + (90 * i) / 20); await page.waitForTimeout(10); }
  console.log("cross mid readout:", await read('[data-slot="readout"]'));
  await page.mouse.up();
  await page.waitForTimeout(500);
  console.log("cross done count:", await page.locator('[data-list="done"] [data-slot="card"]').count());

  await page.goto("http://localhost:5391/?experiments&experiment=dnd-overlay");
  await page.waitForTimeout(800);
  const row = page.locator('[data-slot="row"]').first();
  const rbox = await row.boundingBox();
  console.log("row box:", JSON.stringify(rbox));
  const rx = rbox.x + rbox.width / 2;
  const ry = rbox.y + rbox.height / 2;
  await page.mouse.move(rx, ry);
  await page.mouse.down();
  for (let i = 1; i <= 20; i += 1) { await page.mouse.move(rx, ry + (150 * i) / 20); await page.waitForTimeout(10); }
  console.log("overlay mid readout:", await read('[data-slot="readout"]'));
  const overlayBox = await page.locator('[data-slot="overlay"]').boundingBox();
  console.log("overlay box mid:", JSON.stringify(overlayBox));
  await page.mouse.up();
  for (const d of [100, 300, 700]) { await page.waitForTimeout(d); console.log("overlay count t+" + d, await page.locator('[data-slot="overlay"]').count()); }
  console.log("overlay order:", JSON.stringify(await page.evaluate(() => Array.from(document.querySelectorAll('[data-slot="row"]')).map((el) => el.getAttribute("data-id")))));
  console.log("errors:", JSON.stringify(errors));
  await browser.close();
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
