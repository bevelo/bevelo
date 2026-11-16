
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1000, height: 820 } });
  await page.goto("http://localhost:5391/dnd-tmp.html?id=dnd-overlay");
  console.log("reduced motion:", await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches));
  await page.waitForTimeout(500);
  const row = page.locator('[data-slot="row"]').first();
  const box = await row.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 16; i += 1) { await page.mouse.move(x, y + (150 * i) / 16); await page.waitForTimeout(10); }
  await page.mouse.up();
  for (const delay of [10, 30, 60, 120, 240, 480]) {
    await page.waitForTimeout(delay);
    const count = await page.locator('[data-slot="overlay"]').count();
    let state = null;
    let box2 = null;
    if (count > 0) {
      state = await page.locator('[data-slot="overlay"]').getAttribute("data-state");
      box2 = await page.locator('[data-slot="overlay"]').boundingBox();
    }
    console.log("t+" + delay + "ms", JSON.stringify({ count, state, y: box2 === null ? null : Math.round(box2.y) }));
  }
  console.log("order:", JSON.stringify(await page.evaluate(() => Array.from(document.querySelectorAll('[data-slot="row"]')).map((el) => el.getAttribute("data-id")))));
  await browser.close();
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
