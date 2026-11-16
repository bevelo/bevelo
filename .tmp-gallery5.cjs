
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page.goto("http://localhost:5391/?experiments&experiment=dnd-cross-list");
  await page.waitForTimeout(800);
  const card = page.locator('[data-card="Search filters"]');
  const box = await card.boundingBox();
  const listBox = await page.locator('[data-list="queue"]').boundingBox();
  const doneBox = await page.locator('[data-list="done"]').boundingBox();
  console.log("card:", JSON.stringify(box), "queue:", JSON.stringify(listBox), "done:", JSON.stringify(doneBox));
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  let lastX = x;
  for (const target of [250, 400, 520]) {
    for (let i = 1; i <= 10; i += 1) {
      const nx = x + ((target - 0) * i) / 10;
      await page.mouse.move(nx, y + (40 * i) / 10);
      await page.waitForTimeout(10);
    }
    await page.waitForTimeout(120);
    console.log("x+" + target, JSON.stringify(await page.evaluate(() => document.querySelector('[data-slot="readout"]')?.textContent ?? null)));
  }
  await page.mouse.up();
  await page.waitForTimeout(700);
  console.log("done:", JSON.stringify(await page.evaluate(() => Array.from(document.querySelectorAll('[data-list="done"] [data-slot="card"]')).map((el) => el.getAttribute("data-card")))));
  await browser.close();
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
