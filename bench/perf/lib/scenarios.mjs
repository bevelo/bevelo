// What each benchmark does to the page, what it reads, and how it proves the work happened.
// A scenario runs once per fresh page; it returns one value per metric and throws when the
// final app state or DOM is not what the interaction should have produced.

import { counters, delta, frame, heapMB } from "./browser.mjs";
import { droppedFrames } from "./stats.mjs";

/** Every metric a scenario may report: its unit and what it means. Lower is better for all. */
export const METRICS = {
  moveMs: { unit: "ms", label: "script+style+layout per pointer move" },
  stepMs: { unit: "ms", label: "script+style+layout per keyboard step" },
  layoutsPerMove: { unit: "count", label: "layouts per pointer move" },
  dropped: { unit: "frames", label: "dropped frames during the drag" },
  longTasks: { unit: "count", label: "long tasks (>50 ms) during the drag" },
  dropMs: { unit: "ms", label: "script+style+layout from pointerup to settled" },
  settleMs: { unit: "ms", label: "wall time from pointerup to settled" },
  offBy: { unit: "rows", label: "rows the pointer drop landed from the row under the pointer" },
  frameMs: { unit: "ms", label: "script+style+layout per scroll frame" },
  blankPx: { unit: "px", label: "mean blank px per frame in a 720 px viewport" },
  blankFrames: { unit: "frames", label: "frames with any blank px" },
  rows: { unit: "count", label: "rows rendered per frame (mean)" },
  mountMs: { unit: "ms", label: "mount to first frame" },
  heapMountMB: { unit: "MB", label: "JS heap after mount (after GC)" },
  heapScrollMB: { unit: "MB", label: "JS heap after the fling (after GC)" },
  jumpPx: { unit: "px", label: "max jump of the first visible row over 10 frames after a prepend" },
  restPx: { unit: "px", label: "offset of the first visible row 10 frames after a prepend (max over prepends)" },
  prependMs: { unit: "ms", label: "script+style+layout per prepend" },
  enterMs: { unit: "ms", label: "script+style+layout to enter 200 items" },
  exitMs: { unit: "ms", label: "script+style+layout to exit 200 items" },
  exitWallMs: { unit: "ms", label: "wall time from hide to the last item removed" },
};

function assert(ok, message) {
  if (!ok) throw new Error(message);
}

const state = (page) => page.evaluate(() => window.__bench.state());

async function center(page, key) {
  const box = await page.locator(`[data-row="${key}"]`).boundingBox();
  assert(box !== null, `row ${key} is not rendered`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * Presses `from`, moves in `steps` equal pointer moves, one per frame, to `to` (a point, or a
 * row key plus a y offset), and releases. The timed region is the moves; the drop is timed
 * from the release until the page is quiet.
 */
async function pointerDrag({ page, cdp, probe }, fromKey, to, steps) {
  const start = await center(page, fromKey);
  const end = typeof to === "string" ? await center(page, to) : to;
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y + 6);
  await frame(page);
  await frame(page);
  await page.evaluate(() => window.__bench.begin());
  await probe?.start();
  const before = await counters(cdp);
  for (let i = 1; i <= steps; i += 1) {
    await page.mouse.move(start.x + ((end.x - start.x) * i) / steps, start.y + 6 + ((end.y - start.y - 6) * i) / steps);
    await frame(page);
  }
  await probe?.stop("moves");
  const after = await counters(cdp);
  const recorded = await page.evaluate(() => window.__bench.end());
  await page.mouse.up();
  const settleMs = await page.evaluate(() => window.__bench.settle(window.__bench.lastRelease));
  const dropped = delta(after, await counters(cdp));
  const moved = delta(before, after);
  return {
    moveMs: moved.busy / steps,
    layoutsPerMove: moved.layouts / steps,
    dropped: droppedFrames(recorded.frames),
    longTasks: recorded.longTasks.length,
    dropMs: dropped.busy,
    settleMs,
  };
}

/** Focuses `key`, lifts it with Space, presses `arrow` `steps` times (two frames each) and drops with Space. */
async function keyboardDrag({ page, cdp, probe }, key, arrow, steps) {
  await page.locator(`[data-row="${key}"]`).focus();
  await page.keyboard.press("Space");
  await frame(page);
  await frame(page);
  await probe?.start();
  const before = await counters(cdp);
  for (let i = 0; i < steps; i += 1) {
    await page.keyboard.press(arrow);
    await frame(page);
    await frame(page);
  }
  await probe?.stop("steps");
  const after = await counters(cdp);
  await page.keyboard.press("Space");
  await page.evaluate(() => window.__bench.settle(window.__bench.lastRelease));
  return { stepMs: delta(before, after).busy / steps };
}

const indexIn = (list, key) => list.indexOf(key);

function assertMoved(list, key, expected, slack, what) {
  const at = indexIn(list, key);
  assert(at >= expected - slack && at <= expected + slack, `${what}: ${key} landed at ${at}, expected ${expected} +/- ${slack}`);
  return Math.abs(at - expected);
}

async function listDrag(ctx, n) {
  // Warm the path once (JIT, first lift) away from the measured rows, then measure.
  await pointerDrag(ctx, "k16", "k20", 20);
  const warm = await state(ctx.page);
  assertMoved(warm.list, "k16", 20, 1, "warmup drag");
  const target = await center(ctx.page, "k12");
  const pointer = await pointerDrag(ctx, "k2", { x: target.x, y: target.y + 8 }, 60);
  const moved = await state(ctx.page);
  assert(moved.list.length === n && new Set(moved.list).size === n, "the list lost or duplicated rows");
  pointer.offBy = assertMoved(moved.list, "k2", 12, 1, "pointer drag");
  const keyboard = await keyboardDrag(ctx, "k5", "ArrowDown", 10);
  const stepped = await state(ctx.page);
  assertMoved(stepped.list, "k5", indexIn(moved.list, "k5") + 10, 0, "keyboard drag");
  return { ...pointer, ...keyboard };
}

async function boardDrag(ctx) {
  await pointerDrag(ctx, "c4-10", "c4-14", 20);
  const warm = await state(ctx.page);
  assertMoved(warm.c4, "c4-10", 14, 1, "warmup drag");
  const target = await center(ctx.page, "c2-8");
  const pointer = await pointerDrag(ctx, "c0-2", { x: target.x, y: target.y + 8 }, 60);
  const moved = await state(ctx.page);
  assert(!moved.c0.includes("c0-2"), "pointer drag: c0-2 is still in its column");
  pointer.offBy = assertMoved(moved.c2, "c0-2", 9, 1, "pointer drag");
  assert(Object.values(moved).flat().length === 1000, "the board lost or duplicated cards");
  const keyboard = await keyboardDrag(ctx, "c1-3", "ArrowDown", 10);
  const stepped = await state(ctx.page);
  assertMoved(stepped.c1, "c1-3", 13, 2, "keyboard drag");
  return { ...pointer, ...keyboard };
}

async function virtualDrag(ctx, n) {
  await pointerDrag(ctx, "k14", "k17", 20);
  const warm = await state(ctx.page);
  assertMoved(warm.list, "k14", 17, 1, "warmup drag");
  const target = await center(ctx.page, "k12");
  const pointer = await pointerDrag(ctx, "k2", { x: target.x, y: target.y + 8 }, 60);
  const moved = await state(ctx.page);
  assert(moved.list.length === n, "the list lost rows");
  pointer.offBy = assertMoved(moved.list, "k2", 12, 1, "pointer drag");
  return pointer;
}


async function editorDrag(ctx, n) {
  const warmTarget = await center(ctx.page, "k12");
  await pointerDrag(ctx, "k8", { x: warmTarget.x, y: warmTarget.y - 12 }, 20);
  const target = await center(ctx.page, "k2");
  const pointer = await pointerDrag(ctx, "k20", { x: target.x, y: target.y - 12 }, 60);
  const moved = await state(ctx.page);
  assert(moved.list.length === n && new Set(moved.list).size === n, "the document lost or duplicated rows");
  const payload = moved.list.indexOf("k20");
  assert(payload >= 0 && moved.list[payload + 1] === "k2", `editor drag: k20 landed at ${payload}, not before k2`);
  return pointer;
}

const FLING_STEP = 600;
const FLING_FRAMES = 120;

async function fling(ctx, count, variable) {
  const { page, cdp, probe } = ctx;
  await page.evaluate(() => window.__bench.settle(performance.now()));
  const heapMountMB = await heapMB(cdp);
  await page.evaluate(() => window.__bench.begin());
  const before = await counters(cdp);
  await probe?.start();
  const sampled = await page.evaluate(([step, frames]) => window.__bench.fling(".scroller", step, frames), [FLING_STEP, FLING_FRAMES]);
  await probe?.stop("fling");
  const after = await counters(cdp);
  const recorded = await page.evaluate(() => window.__bench.end());
  await page.evaluate(() => window.__bench.settle(performance.now()));
  assert(sampled.top >= FLING_STEP * FLING_FRAMES - 1, `the fling stopped at ${sampled.top}px`);
  const first = await page.evaluate(() => window.__bench.firstVisible(".scroller"));
  const index = Number(first?.slice(1));
  if (!variable) assert(Math.abs(index - Math.round(sampled.top / 32)) <= 1, `fixed rows: row ${first} is first at ${sampled.top}px`);
  else assert(index > 0 && index < count, `variable rows: no row in view at ${sampled.top}px`);
  const frames = sampled.blank.length;
  return {
    frameMs: delta(before, after).busy / FLING_FRAMES,
    dropped: droppedFrames(recorded.frames),
    longTasks: recorded.longTasks.length,
    blankPx: sampled.blank.reduce((a, b) => a + b, 0) / frames,
    blankFrames: sampled.blank.filter((px) => px > 0.5).length,
    rows: sampled.rows.reduce((a, b) => a + b, 0) / frames,
    mountMs: ctx.mountMs,
    heapMountMB,
    heapScrollMB: await heapMB(cdp),
  };
}

async function chat(ctx, initial, page, prepends) {
  await ctx.page.evaluate(() => window.__bench.settle(performance.now()));
  let jumpPx = 0;
  let restPx = 0;
  let busy = 0;
  for (let i = 0; i < prepends; i += 1) {
    const key = await ctx.page.evaluate(() => window.__bench.firstVisible(".scroller"));
    assert(key !== null, "no row in view");
    const before = await counters(ctx.cdp);
    const tracked = await ctx.page.evaluate((k) => window.__bench.track(k, () => window.__bench.actions.prepend(), 10), key);
    busy += delta(before, await counters(ctx.cdp)).busy;
    for (const top of tracked.after) jumpPx = Math.max(jumpPx, top === null ? Infinity : Math.abs(top - tracked.before));
    const rest = tracked.after.at(-1);
    restPx = Math.max(restPx, rest === null || rest === undefined ? Infinity : Math.abs(rest - tracked.before));
    await ctx.page.evaluate(() => window.__bench.settle(performance.now()));
  }
  const { count } = await state(ctx.page);
  assert(count === initial + page * prepends, `expected ${initial + page * prepends} messages, the app has ${count}`);
  return { jumpPx: Number.isFinite(jumpPx) ? jumpPx : 9999, restPx: Number.isFinite(restPx) ? restPx : 9999, prependMs: busy / prepends };
}

async function presence({ page, cdp, probe }) {
  const rows = () => page.locator("[data-row]").count();
  await probe?.start();
  let before = await counters(cdp);
  const shown = await page.evaluate(async () => {
    const t0 = performance.now();
    window.__bench.actions.show();
    return window.__bench.settle(t0);
  });
  const enterMs = delta(before, await counters(cdp)).busy;
  await probe?.stop("enter");
  assert((await rows()) === 200, "show: 200 rows are not mounted");
  assert(shown >= 150, `show settled in ${shown} ms, before a 200 ms enter could play`);
  before = await counters(cdp);
  await page.evaluate(() => window.__bench.begin());
  const exitWallMs = await page.evaluate(async () => {
    const t0 = performance.now();
    window.__bench.actions.hide();
    return window.__bench.settle(t0);
  });
  const recorded = await page.evaluate(() => window.__bench.end());
  const exitMs = delta(before, await counters(cdp)).busy;
  assert((await rows()) === 0, "hide: rows are still mounted");
  assert(exitWallMs >= 150, `hide settled in ${exitWallMs} ms, before a 200 ms exit could play`);
  return { enterMs, exitMs, exitWallMs, longTasks: recorded.longTasks.length, dropped: droppedFrames(recorded.frames) };
}

/**
 * Every scenario: `sides` are the fixtures it compares (Bevelo first), `query` the page params,
 * `run` the interaction. `gate` names the metrics `check:perf` holds against the baseline.
 */
export const scenarios = [
  {
    id: "dnd-list-1000",
    title: "dnd: sortable list, 1,000 items",
    sides: ["dnd-list/bevelo", "dnd-list/dndkit"],
    query: "n=1000",
    run: (ctx) => listDrag(ctx, 1000),
    gate: ["moveMs", "stepMs", "dropMs"],
  },
  {
    id: "dnd-axis-1000",
    title: "dnd: table-axis overlap projection, 1,000 rows",
    sides: ["dnd-list/bevelo", "dnd-list/axis"],
    query: "n=1000",
    run: (ctx) => listDrag(ctx, 1000),
    gate: [],
  },
  {
    id: "dnd-editor-1000",
    title: "dnd: editor block projection, 1,000 nested rows",
    sides: ["dnd-editor/tree", "dnd-editor/blocks"],
    query: "n=1000",
    run: (ctx) => editorDrag(ctx, 1000),
    gate: [],
  },
  {
    id: "dnd-board-5x200",
    title: "dnd: board, 5 columns x 200 cards",
    sides: ["dnd-board/bevelo", "dnd-board/dndkit"],
    query: "columns=5&cards=200",
    run: boardDrag,
    gate: ["moveMs", "stepMs"],
  },
  {
    id: "dnd-virtual-10k",
    title: "dnd: virtualized column, 10,000 rows",
    sides: ["dnd-virtual/bevelo", "dnd-virtual/dndkit"],
    query: "n=10000",
    run: (ctx) => virtualDrag(ctx, 10000),
    gate: ["moveMs"],
  },
  ...[10_000, 100_000].flatMap((count) =>
    [false, true].map((variable) => ({
      id: `virtual-${count / 1000}k-${variable ? "variable" : "fixed"}`,
      title: `virtual: ${count.toLocaleString("en")} rows, ${variable ? "variable" : "fixed"} heights`,
      sides: ["virtual/bevelo", "virtual/tanstack"],
      query: `n=${count}&variable=${variable ? 1 : 0}`,
      run: (ctx) => fling(ctx, count, variable),
      gate: count === 100_000 ? ["frameMs"] : [],
    })),
  ),
  {
    id: "chat-prepend",
    title: "virtual: chat, 200 messages + 5 prepends of 50",
    sides: ["chat/bevelo", "chat/tanstack"],
    query: "n=200&page=50",
    run: (ctx) => chat(ctx, 200, 50, 5),
    gate: ["jumpPx"],
  },
  {
    id: "presence-200",
    title: "presence: 200 items enter and exit",
    sides: ["presence/bevelo", "presence/motion"],
    query: "n=200",
    run: presence,
    gate: ["enterMs", "exitMs"],
  },
];
