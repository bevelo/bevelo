
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2 });
  await page.goto("http://localhost:5391/?experiments&experiment=dnd-sortable-list");
  await page.waitForTimeout(900);
  const info = await page.evaluate(() => {
    const pick = (sel) => {
      const el = document.querySelector(sel);
      if (el === null) return null;
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, bgi: s.backgroundImage.slice(0, 40), color: s.color, padding: s.padding, border: s.borderColor, display: s.display };
    };
    return {
      button: pick('[data-slot="action"]'),
      readout: pick('[data-slot="readout"]'),
      row: pick('[data-slot="row"]'),
      label: pick('[data-slot="label"]'),
      grip: pick('[data-slot="grip"]'),
      scopeSupported: CSS.supports("selector(@scope)") || (typeof CSSScopeRule !== "undefined"),
    };
  });
  console.log(JSON.stringify(info, null, 1));
  const stage = page.locator('.experiments-stage');
  await stage.screenshot({ path: "/tmp/gallery-stage.png" });
  await browser.close();
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
