
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2 });
  await page.goto("http://localhost:5391/?experiments&experiment=dnd-sortable-list");
  await page.waitForTimeout(900);
  const info = await page.evaluate(() => {
    const s = (sel) => { const el = document.querySelector(sel); const st = getComputedStyle(el); const r = el.getBoundingClientRect(); return { rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)], bg: st.backgroundColor, color: st.color }; };
    return { grip: s('[data-slot="dnd-grip"]'), label: s('[data-slot="dnd-label"]'), row: s('[data-slot="dnd-row"]') };
  });
  console.log(JSON.stringify(info));
  await page.locator('.experiments-stage').screenshot({ path: "/tmp/gallery-stage2.png" });
  await browser.close();
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
