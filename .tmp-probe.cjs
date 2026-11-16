
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
  const logs = [];
  page.on("pageerror", (e) => logs.push("pageerror: " + e.message));
  page.on("console", (m) => logs.push(m.type() + ": " + m.text()));
  const res = await page.goto("http://localhost:5391/?experiments&experiment=dnd-sortable-list");
  await page.waitForTimeout(2000);
  console.log("status:", res.status());
  console.log("logs:", JSON.stringify(logs.slice(0, 20), null, 1));
  const text = await page.evaluate(() => document.body.innerText);
  console.log("body:", JSON.stringify(text.slice(0, 600)));
  const html = await page.evaluate(() => document.body.innerHTML.length);
  console.log("html length:", html);
  await page.screenshot({ path: "/tmp/probe.png" });
  await browser.close();
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
