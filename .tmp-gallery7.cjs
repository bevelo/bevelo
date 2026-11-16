
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page.goto("http://localhost:5391/?experiments&experiment=dnd-sortable-list");
  await page.waitForTimeout(900);
  const info = await page.evaluate(() => {
    const row = document.querySelector('[data-slot="row"]');
    const out = [];
    for (const el of [row, ...row.querySelectorAll("*")]) {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const before = getComputedStyle(el, "::before");
      out.push({
        tag: el.tagName,
        slot: el.getAttribute("data-slot"),
        rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
        bg: s.backgroundColor,
        color: s.color,
        before: before.content + "|" + before.backgroundColor + "|" + before.display,
      });
    }
    return out;
  });
  console.log(JSON.stringify(info, null, 1));
  await browser.close();
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
