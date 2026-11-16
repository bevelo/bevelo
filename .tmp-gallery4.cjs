
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page.goto("http://localhost:5391/?experiments&experiment=dnd-cross-list");
  await page.waitForTimeout(800);
  const card = page.locator('[data-card="Search filters"]');
  const box = await card.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 24; i += 1) { await page.mouse.move(x + (520 * i) / 24, y + (60 * i) / 24); await page.waitForTimeout(8); }
  const mid = await page.evaluate(() => document.querySelector('[data-slot="readout"]')?.textContent ?? null);
  await page.mouse.up();
  await page.waitForTimeout(600);
  console.log("mid:", JSON.stringify(mid));
  console.log("done:", JSON.stringify(await page.evaluate(() => Array.from(document.querySelectorAll('[data-list="done"] [data-slot="card"]')).map((el) => el.getAttribute("data-card")))));
  await page.screenshot({ path: "/tmp/cross-list-gallery.png" });
  await browser.close();
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
