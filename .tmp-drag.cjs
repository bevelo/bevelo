
const { chromium } = require("playwright");

const url = process.argv[2];
const plan = JSON.parse(process.argv[3]);

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1000, height: 820 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  await page.goto(url);
  await page.waitForTimeout(900);

  for (const step of plan.steps) {
    const from = page.locator(step.from).first();
    const box = await from.boundingBox();
    if (box === null) { console.log("NO BOX", step.from); continue; }
    const startX = box.x + box.width / 2 + (step.dx0 || 0);
    const startY = box.y + box.height / 2 + (step.dy0 || 0);
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.waitForTimeout(60);
    const targetX = startX + (step.dx || 0);
    const targetY = startY + (step.dy || 0);
    const steps = 24;
    for (let i = 1; i <= steps; i += 1) {
      await page.mouse.move(startX + ((targetX - startX) * i) / steps, startY + ((targetY - startY) * i) / steps);
      await page.waitForTimeout(12);
    }
    if (step.readMid) console.log("mid:", await page.evaluate((sel) => document.querySelector(sel)?.textContent, step.readMid));
    await page.mouse.up();
    await page.waitForTimeout(500);
  }

  for (const read of plan.reads) {
    const value = await page.evaluate((sel) => document.querySelector(sel)?.textContent ?? null, read.sel);
    console.log(read.label + ":", JSON.stringify(value));
  }
  for (const check of (plan.checks || [])) {
    const value = await page.evaluate((sel) => Array.from(document.querySelectorAll(sel)).map((el) => el.getAttribute("data-id") ?? el.textContent?.trim()), check.sel);
    console.log(check.label + ":", JSON.stringify(value));
  }
  console.log("errors:", JSON.stringify(errors));
  if (plan.shot) await page.screenshot({ path: plan.shot });
  await browser.close();
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
