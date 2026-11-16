
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  const ids = ["dnd-sortable-list","dnd-sortable-grid","dnd-handle","dnd-kanban","dnd-cross-list","dnd-overlay","dnd-multi-select","dnd-keyboard","dnd-modifiers"];
  for (const id of ids) {
    await page.goto("http://localhost:5391/?experiments&experiment=" + id);
    await page.waitForTimeout(900);
    const title = await page.textContent("h1");
    const rootCount = await page.locator("[data-example='" + id + "']").count();
    const slots = await page.evaluate(() => Array.from(document.querySelectorAll("[data-slot]")).map((el) => el.getAttribute("data-slot")).filter((v, i, a) => a.indexOf(v) === i).slice(0, 8));
    console.log(id, "| title:", JSON.stringify(title), "| root:", rootCount, "| slots:", JSON.stringify(slots));
  }
  // One real drag in the gallery chrome, on the canonical list.
  await page.goto("http://localhost:5391/?experiments&experiment=dnd-sortable-list");
  await page.waitForTimeout(800);
  const row = page.locator('[data-slot="row"]').first();
  const box = await row.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 20; i += 1) { await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + (150 * i) / 20); await page.waitForTimeout(8); }
  const mid = await page.textContent('[data-slot="readout"]');
  await page.mouse.up();
  await page.waitForTimeout(500);
  console.log("gallery mid-drag readout:", JSON.stringify(mid));
  console.log("gallery order:", JSON.stringify(await page.evaluate(() => Array.from(document.querySelectorAll('[data-slot="row"]')).map((el) => el.getAttribute("data-id")))));
  console.log("errors:", JSON.stringify(errors));
  await page.screenshot({ path: "/tmp/gallery.png" });
  await browser.close();
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
