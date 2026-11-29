import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const compatBase = process.env.MOTION_PREVIEW_URL ?? "http://127.0.0.1:5430";
const referenceBase = process.env.MOTION_REFERENCE_URL ?? "http://localhost:9990";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const rows = [];
const only = process.env.MOTION_BEHAVIOR_ONLY;
const clocked = new WeakMap();

async function tick(page, milliseconds) {
  if (clocked.get(page) === true) await page.clock.runFor(milliseconds);
  else await page.waitForTimeout(milliseconds);
}

async function inspect(page, selector) {
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      if (animation.startTime !== null) animation.currentTime = Math.max(0, performance.now() - Number(animation.startTime));
    }
  });
  return page.locator(selector).first().evaluate((element) => {
    const style = getComputedStyle(element);
    const matrix = new DOMMatrix(style.transform);
    return {
      width: Number.parseFloat(style.width),
      height: Number.parseFloat(style.height),
      x: matrix.m41,
      y: matrix.m42,
      scale: matrix.a,
      opacity: Number(style.opacity),
      shadow: style.boxShadow,
      dash: style.strokeDasharray,
      dashProgress: element instanceof SVGGeometryElement ? (() => {
        const parts = style.strokeDasharray.split(/[,\s]+/).map(Number).filter(Number.isFinite);
        const first = parts[0] ?? 0;
        return parts.every((part) => Math.abs(part) <= 1) ? first : first / element.getTotalLength();
      })() : undefined,
      totalLength: element instanceof SVGGeometryElement ? element.getTotalLength() : undefined,
      pathLength: element.getAttribute("pathLength"),
      transform: style.transform,
    };
  });
}

async function open(id, reference, run, controlled = true) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  clocked.set(page, controlled);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    if (controlled) {
      await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
      await page.clock.setFixedTime(new Date("2026-01-01T00:00:00Z"));
    }
    const url = reference
      ? referenceBase + "/?example=" + encodeURIComponent(id)
      : compatBase + "/?official=official-" + encodeURIComponent(id);
    await page.goto(url, { waitUntil: "load" });
    await page.waitForFunction(() => (document.querySelector("#root")?.childElementCount ?? 0) > 0, undefined, { polling: 100 });
    if (!reference) {
      for (let attempt = 0; attempt < 100; attempt += 1) {
        if (await page.locator("[data-example]").count() > 0) break;
        if (controlled) await page.clock.runFor(16);
        else await page.waitForTimeout(16);
      }
      await page.waitForSelector("[data-example]", { state: "attached", timeout: 10000 });
    }
    if (controlled) await page.clock.setFixedTime(new Date("2026-01-01T00:00:00Z"));
    const result = await run(page);
    return { ...result, errors };
  } finally {
    await page.close();
  }
}

async function compare(id, run, verify, controlled = true) {
  if (only !== undefined && only !== id) return;
  try {
    const reference = await open(id, true, run, controlled);
    const compat = await open(id, false, run, controlled);
    const failures = verify(reference, compat);
    rows.push({ id, status: failures.length === 0 ? "checked" : "failed", failures, reference, compat });
    console.log((failures.length === 0 ? "checked  " : "FAILED   ") + id + (failures.length ? " · " + failures.join("; ") : ""));
  } catch (error) {
    rows.push({ id, status: "error", error: error instanceof Error ? error.message : String(error) });
    console.log("ERROR    " + id + " · " + (error instanceof Error ? error.message.split("\n")[0] : String(error)));
  }
}

async function compareLocal(id, run, verify, controlled = true) {
  if (only !== undefined && only !== id) return;
  try {
    const compat = await open(id, false, run, controlled);
    const failures = verify(compat);
    rows.push({ id, status: failures.length === 0 ? "checked" : "failed", failures, compat });
    console.log((failures.length === 0 ? "checked  " : "FAILED   ") + id + (failures.length ? " · " + failures.join("; ") : ""));
  } catch (error) {
    rows.push({ id, status: "error", error: error instanceof Error ? error.message : String(error) });
    console.log("ERROR    " + id + " · " + (error instanceof Error ? error.message.split("\n")[0] : String(error)));
  }
}

const near = (actual, expected, tolerance, label, failures) => {
  if (actual === undefined || Math.abs(actual - expected) > tolerance) failures.push(`${label}: ${actual} != ${expected}±${tolerance}`);
};
const different = (left, right, tolerance, label, failures) => {
  if (left === undefined || right === undefined || Math.abs(left - right) > tolerance) failures.push(`${label}: ${left} vs ${right}`);
};
const whiteBox = 'div[style*="background: white"]';

try {
  await compare("LazyMotion-sync", async (page) => {
    const samples = [];
    for (let index = 0; index < 60; index += 1) {
      await tick(page, 50);
      samples.push(await inspect(page, whiteBox));
    }
    return {
      samples,
      min: Math.min(...samples.map((sample) => sample.width)),
      max: Math.max(...samples.map((sample) => sample.width)),
      end: samples[samples.length - 1],
    };
  }, (reference, compat) => {
    const failures = [];
    near(compat.min, 50, 4, "minimum width", failures);
    near(compat.max, 200, 5, "maximum width", failures);
    near(compat.end.width, 100, 3, "final width", failures);
    different(compat.min, reference.min, 4, "reference minimum", failures);
    different(compat.max, reference.max, 5, "reference maximum", failures);
    return failures;
  }, true);

  await compare("Animation-keyframes", async (page) => {
    await tick(page,1000);
    const middle = await inspect(page, whiteBox);
    await tick(page,1000);
    const end = await inspect(page, whiteBox);
    await page.locator(whiteBox).click();
    await tick(page,50);
    const replay = await inspect(page, whiteBox);
    await tick(page, 1950);
    const replayEnd = await inspect(page, whiteBox);
    return { middle, end, replay, replayEnd };
  }, (reference, compat) => {
    const failures = [];
    different(compat.middle.x, reference.middle.x, 12, "middle x", failures);
    near(compat.end.x, 200, 2, "end x", failures);
    if (!(compat.replay.x > 0 && compat.replay.x < 200)) failures.push("equal keyframes did not replay");
    if (!(reference.replay.x > 0 && reference.replay.x < 200)) failures.push("reference replay did not start");
    near(compat.replayEnd.x, 200, 2, "replay end x", failures);
    return failures;
  });

  await compare("transition-arc-playground", async (page) => {
    const shape = 'div[style*="background: tomato"]';
    await tick(page, 16);
    await page.locator("button").filter({ hasText: "Toggle" }).click();
    const samples = [];
    for (let index = 0; index < 15; index += 1) {
      await tick(page, 100);
      samples.push(await inspect(page, shape));
    }
    return { samples, peak: Math.max(...samples.map((sample) => Math.abs(sample.y))), end: samples[samples.length - 1] };
  }, (reference, compat) => {
    const failures = [];
    if (compat.peak < 20) failures.push("arc stayed on the straight path");
    different(compat.peak, reference.peak, 8, "arc peak", failures);
    near(compat.end.x, 400, 5, "arc end x", failures);
    near(compat.end.y, 0, 5, "arc end y", failures);
    return failures;
  });

  await compare("Events-whileTap-variants", async (page) => {
    const child = page.locator("[data-testid='child']");
    await tick(page,16);
    const initial = await inspect(page, "[data-testid='child']");
    const box = await child.boundingBox();
    if (box === null) throw new Error("tap child is not visible");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await tick(page,300);
    const pressed = await inspect(page, "[data-testid='child']");
    await page.mouse.up();
    await tick(page,1500);
    const released = await inspect(page, "[data-testid='child']");
    return { initial, pressed, released };
  }, (reference, compat) => {
    const failures = [];
    near(compat.initial.scale, 0.5, 0.01, "initial scale", failures);
    if (!(compat.pressed.scale > 0.5)) failures.push("press did not increase scale");
    different(compat.pressed.scale, reference.pressed.scale, 0.12, "pressed scale", failures);
    near(compat.released.scale, 0.5, 0.03, "released scale", failures);
    return failures;
  });

  await compare("SVG-path", async (page) => {
    const selector = "path[stroke^='hsl']";
    await tick(page, 16);
    const initial = await inspect(page, selector);
    await page.locator("svg").click({ position: { x: 200, y: 200 } });
    await tick(page, 200);
    const middle = await inspect(page, selector);
    await tick(page, 1800);
    const end = await inspect(page, selector);
    return { initial, middle, end };
  }, (reference, compat) => {
    const failures = [];
    if (compat.middle.dash === compat.initial.dash) failures.push("SVG dash did not animate");
    different(compat.middle.dashProgress, reference.middle.dashProgress, 0.05, "SVG dash progress", failures);
    if (!(compat.end.opacity > 0.9)) failures.push("tick opacity did not arrive");
    return failures;
  }, false);

  await compare("Drag-draggable", async (page) => {
    await tick(page,16);
    const box = await page.locator(whiteBox).boundingBox();
    if (box === null) throw new Error("drag target is not visible");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 50, box.y + box.height / 2 + 40, { steps: 4 });
    await tick(page,32);
    const during = await inspect(page, whiteBox);
    await page.mouse.up();
    await tick(page,2000);
    const end = await inspect(page, whiteBox);
    return { during, end };
  }, (reference, compat) => {
    const failures = [];
    different(compat.during.x, reference.during.x, 15, "drag x", failures);
    different(compat.during.y, reference.during.y, 15, "drag y", failures);
    near(compat.end.x, 100, 3, "constraint x", failures);
    near(compat.end.y, 100, 3, "constraint y", failures);
    return failures;
  });

  await compare("useScroll", async (page) => {
    await tick(page,16);
    await page.evaluate(() => {
      const scroller = [...document.querySelectorAll("div")].find((element) => getComputedStyle(element).overflow === "scroll");
      if (!(scroller instanceof HTMLElement)) throw new Error("missing element scroller");
      scroller.scrollTop = 400;
      scroller.dispatchEvent(new Event("scroll"));
    });
    await tick(page, 2500);
    const bar = await inspect(page, whiteBox);
    return { bar, ...await page.evaluate(() => {
      const scroller = [...document.querySelectorAll("div")].find((element) => getComputedStyle(element).overflow === "scroll");
      return { scrollTop: scroller?.scrollTop, progress: scroller === undefined ? 0 : scroller.scrollTop / (scroller.scrollHeight - scroller.clientHeight) };
    }) };
  }, (reference, compat) => {
    const failures = [];
    if (!(compat.bar.scale > 0)) failures.push("scroll did not scale the progress bar");
    different(compat.bar.scale, compat.progress, 0.005, "scroll progress", failures);
    different(reference.bar.scale, reference.progress, 0.005, "reference scroll progress", failures);
    return failures;
  }, false);

  await compareLocal("AnimatePresence-switch", async (page) => {
    const colored = 'div[style*="background: green"], div[style*="background: blue"]';
    await tick(page,16);
    await page.locator('div[style*="background: green"]').click({ force: true });
    await tick(page,300);
    const duringCount = await page.locator(colored).count();
    const during = await inspect(page, 'div[style*="background: green"]');
    await tick(page,1500);
    const endCount = await page.locator(colored).count();
    const end = await inspect(page, 'div[style*="background: blue"]');
    return { duringCount, during, endCount, end };
  }, (compat) => {
    const failures = [];
    if (compat.duringCount !== 2) failures.push("exit did not overlap the entering child");
    if (!(compat.during.opacity > 0 && compat.during.opacity < 1)) failures.push("exit opacity did not animate");
    if (compat.endCount !== 1) failures.push("exiting child was not removed");
    near(compat.end.opacity, 1, 0.01, "entered opacity", failures);
    return failures;
  });
  await compare("Animation-between-value-types-x", async (page) => {
    await page.locator(whiteBox).click();
    await tick(page, 2500);
    const middle = await inspect(page, whiteBox);
    await tick(page, 3000);
    const end = await inspect(page, whiteBox);
    return { middle, end };
  }, (reference, compat) => {
    const failures = [];
    different(compat.middle.x, reference.middle.x, 12, "unit-conversion x", failures);
    near(compat.end.x, 300, 3, "unit-conversion end", failures);
    return failures;
  });

  await compare("Animation-between-value-types", async (page) => {
    await page.mouse.click(600, 400);
    await tick(page, 5500);
    const percent = await inspect(page, whiteBox);
    await page.mouse.click(600, 400);
    await tick(page, 5500);
    const calc = await inspect(page, whiteBox);
    return { percent, calc };
  }, (reference, compat) => {
    const failures = [];
    different(compat.percent.width, reference.percent.width, 8, "percentage width", failures);
    different(compat.calc.width, reference.calc.width, 8, "calc width", failures);
    return failures;
  });

  await compare("Animation-boxShadow", async (page) => {
    await page.locator(whiteBox).click();
    await tick(page, 2500);
    return inspect(page, whiteBox);
  }, (reference, compat) => {
    const failures = [];
    if (!compat.shadow.includes("5px 5px 5px")) failures.push("box-shadow did not shrink: " + compat.shadow);
    if (compat.shadow !== reference.shadow) failures.push("box-shadow differs: " + compat.shadow + " vs " + reference.shadow);
    return failures;
  });

  await compareLocal("Animation-stagger", async (page) => {
    await tick(page, 1600);
    const opened = await page.locator("li").evaluateAll((items) => items.map((item) => ({
      scale: new DOMMatrix(getComputedStyle(item).transform).a,
      opacity: Number(getComputedStyle(item).opacity),
    })));
    await page.locator("ul").click();
    await tick(page, 2500);
    const parent = await inspect(page, "ul");
    const closed = await page.locator("li").evaluateAll((items) => items.map((item) => ({
      scale: new DOMMatrix(getComputedStyle(item).transform).a,
      opacity: Number(getComputedStyle(item).opacity),
    })));
    return { opened, parent, closed };
  }, (compat) => {
    const failures = [];
    if (compat.opened.some((item) => item.scale < 0.99 || item.opacity < 0.99)) failures.push("staggered children did not open");
    if (compat.closed.some((item) => Math.abs(item.scale - 0.5) > 0.02 || Math.abs(item.opacity - 0.1) > 0.02)) failures.push("staggered children did not close");
    near(compat.parent.x, -180, 3, "sidebar closed x", failures);
    return failures;
  });

  await compareLocal("AnimatePresence-variants", async (page) => {
    await page.waitForFunction(() => [...document.querySelectorAll("li")].some((item) => {
      const opacity = Number(getComputedStyle(item).opacity);
      return opacity > 0 && opacity < 1;
    }), undefined, { timeout: 8000 });
    const during = await page.locator("li").evaluateAll((items) => items.map((item) => Number(getComputedStyle(item).opacity)));
    await page.waitForFunction(() => document.querySelector("ul") === null, undefined, { timeout: 8000 });
    return { during, count: await page.locator("ul").count() };
  }, (compat) => {
    const failures = [];
    if (compat.during.length === 0 || !compat.during.some((opacity) => opacity < 1)) failures.push("variant exit did not animate");
    if (compat.count !== 0) failures.push("variant exit did not remove the tree");
    return failures;
  }, false);

  for (const id of ["Layout-Projection-scale-position", "Layout-Projection-scale-size"]) {
    await compare(id, async (page) => {
      await tick(page, 16);
      const initial = await inspect(page, "#child");
      await page.locator("#parent").click();
      await tick(page, 1000);
      const during = await inspect(page, "#child");
      await tick(page, 3000);
      const end = await inspect(page, "#child");
      return { initial, during, end };
    }, (reference, compat) => {
      const failures = [];
      if (compat.during.transform === "none") failures.push("layout did not animate");
      if (!(compat.end.height < compat.initial.height * 0.8)) failures.push("layout did not reach the smaller text box");
      different(compat.end.height, reference.end.height, 8, "layout end height", failures);
      return failures;
    });
  }

  await compare("Pinch-photo", async (page) => {
    const shape = 'div[style*="linear-gradient"]';
    await page.locator(shape).hover();
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -300);
    await page.keyboard.up("Control");
    await tick(page, 600);
    return inspect(page, shape);
  }, (reference, compat) => {
    const failures = [];
    if (!(compat.scale > 1)) failures.push("trackpad pinch did not zoom");
    different(compat.scale, reference.scale, 0.3, "pinch zoom", failures);
    return failures;
  }, false);
} catch (error) {
  rows.push({ id: "harness", status: "failed", error: error instanceof Error ? error.stack : String(error) });
  console.error(error);
} finally {
  await browser.close();
}

await mkdir(resolve(root, ".audit"), { recursive: true });
const summary = { checked: rows.filter((row) => row.status === "checked").length, failed: rows.filter((row) => row.status !== "checked").length };
await writeFile(resolve(root, ".audit/motion-behaviors.json"), JSON.stringify({ summary, rows }, null, 2) + "\n");
console.log(JSON.stringify(summary));
if (summary.failed > 0) process.exitCode = 1;
