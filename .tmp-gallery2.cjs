
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => errors.push(m.type() + ": " + m.text().slice(0, 300)));
  const res = await page.goto("http://localhost:5391/?experiments&experiment=dnd-sortable-list");
  await page.waitForTimeout(1500);
  console.log("status:", res.status());
  console.log("logs:", JSON.stringify(errors.slice(0, 12), null, 1));
  console.log("body text:", JSON.stringify((await page.evaluate(() => document.body.innerText)).slice(0, 500)));
  console.log("html length:", await page.evaluate(() => document.body.innerHTML.length));
  await browser.close();
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
