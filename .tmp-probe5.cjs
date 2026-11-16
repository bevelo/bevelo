
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1000, height: 820 } });
  page.on("console", (m) => { const t = m.text(); if (t.startsWith("DBG")) console.log(t); });
  await page.goto("http://localhost:5391/dnd-tmp.html?id=dnd-overlay");
  await page.evaluate(() => { globalThis.__dbg = true; });
  await page.waitForTimeout(800);
  const row = page.locator('[data-slot="row"]').first();
  const box = await row.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 16; i += 1) { await page.mouse.move(x, y + (150 * i) / 16); await page.waitForTimeout(10); }
  await page.mouse.up();
  await page.waitForTimeout(700);
  console.log("order:", JSON.stringify(await page.evaluate(() => Array.from(document.querySelectorAll('[data-slot="row"]')).map((el) => el.getAttribute("data-id")))));
  await browser.close();
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
