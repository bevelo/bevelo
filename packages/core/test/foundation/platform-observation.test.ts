import { describe, expect, it } from "vite-plus/test";
import {
  RESIZE_TOLERANCE,
  applyResizeBatch,
  observationPlan,
  scrollEdges,
} from "../../src/foundation/platform/observation";
import type { ObservationPlan, ResizeState } from "../../src/foundation/platform/index";

const plan = observationPlan([
  { key: "trigger", role: "trigger" },
  { key: "content", role: "content" },
  { key: "list", role: "container" },
]);

const size = (key: string, width: number, height: number) => ({ key, size: { width, height } });

describe("observationPlan", () => {
  it("watches every box for resize, and each role for what it can answer", () => {
    expect(plan).toEqual({
      resize: ["trigger", "content", "list"],
      scroll: ["list"],
      intersection: ["trigger", "content"],
      box: "border-box",
    });
  });

  it("watches a key asked for by two roles once per list", () => {
    const shared = observationPlan([
      { key: "panel", role: "content" },
      { key: "panel", role: "container" },
      { key: "panel", role: "content" },
    ]);
    expect(shared.resize).toEqual(["panel"]);
    expect(shared.scroll).toEqual(["panel"]);
    expect(shared.intersection).toEqual(["panel"]);
  });

  it("answers an empty request with an empty plan", () => {
    expect(observationPlan([])).toEqual({ resize: [], scroll: [], intersection: [], box: "border-box" });
  });

  it("keeps the order the caller asked in", () => {
    const ordered = observationPlan([
      { key: "b", role: "trigger" },
      { key: "a", role: "trigger" },
    ]);
    expect(ordered.resize).toEqual(["b", "a"]);
  });
});

describe("applyResizeBatch", () => {
  const baseline = applyResizeBatch(undefined, [size("trigger", 120, 40), size("content", 300, 200)], plan);

  it("treats the first delivery as the baseline and reports nothing", () => {
    expect(baseline.baseline).toBe(true);
    expect(baseline.resized).toEqual([]);
    expect(baseline.ignored).toEqual([]);
    expect(baseline.state.get("trigger")).toEqual({ width: 120, height: 40 });
  });

  it("reports a size that changed by more than the tolerance", () => {
    const next = applyResizeBatch(baseline.state, [size("trigger", 120, 40), size("content", 301, 200)], plan);
    expect(next.baseline).toBe(false);
    expect(next.resized).toEqual(["content"]);
  });

  it("reports nothing when the sizes are only fractionally different", () => {
    const jitter = applyResizeBatch(
      baseline.state,
      [size("trigger", 120.4, 40), size("content", 300, 200.3)],
      plan,
    );
    expect(jitter.resized).toEqual([]);
    expect(jitter.state.get("trigger")?.width).toBe(120.4);
  });

  it("counts a difference of exactly the tolerance as a resize", () => {
    const half = applyResizeBatch(baseline.state, [size("trigger", 120 + RESIZE_TOLERANCE, 40)], plan);
    expect(half.resized).toEqual(["trigger"]);
  });

  it("reports changes in plan order, not delivery order", () => {
    const both = applyResizeBatch(
      baseline.state,
      [size("content", 400, 300), size("trigger", 200, 60)],
      plan,
    );
    expect(both.resized).toEqual(["trigger", "content"]);
  });

  it("ignores a key that is not in the plan", () => {
    const extra = applyResizeBatch(baseline.state, [size("elsewhere", 10, 10)], plan);
    expect(extra.ignored).toEqual(["elsewhere"]);
    expect(extra.resized).toEqual([]);
    expect(extra.state.has("elsewhere")).toBe(false);
  });

  it("never overwrites a good measurement with a failed one", () => {
    const failed = applyResizeBatch(baseline.state, [size("trigger", Number.NaN, 40)], plan);
    expect(failed.ignored).toEqual(["trigger"]);
    expect(failed.resized).toEqual([]);
    expect(failed.state.get("trigger")).toEqual({ width: 120, height: 40 });
  });

  it("leaves a key absent when its first measurement fails", () => {
    const first = applyResizeBatch(undefined, [size("trigger", Number.NaN, 40), size("content", 300, 200)], plan);
    expect(first.state.has("trigger")).toBe(false);
    expect(first.ignored).toEqual(["trigger"]);
  });

  it("refuses a negative size, which no box can have", () => {
    const negative = applyResizeBatch(baseline.state, [size("trigger", -1, 40)], plan);
    expect(negative.state.get("trigger")).toEqual({ width: 120, height: 40 });
  });

  it("keeps the later measurement when a batch delivers one key twice", () => {
    const twice = applyResizeBatch(baseline.state, [size("trigger", 200, 40), size("trigger", 300, 40)], plan);
    expect(twice.state.get("trigger")).toEqual({ width: 300, height: 40 });
    expect(twice.resized).toEqual(["trigger"]);
  });

  it("answers an empty delivery with the state it had", () => {
    const empty = applyResizeBatch(baseline.state, [], plan);
    expect(empty.resized).toEqual([]);
    expect(empty.baseline).toBe(false);
    expect([...empty.state.entries()]).toEqual([...baseline.state.entries()]);
  });

  it("answers the same question the same way twice", () => {
    const once = applyResizeBatch(baseline.state, [size("trigger", 200, 40)], plan);
    const again = applyResizeBatch(baseline.state, [size("trigger", 200, 40)], plan);
    expect(again.resized).toEqual(once.resized);
    expect([...again.state.entries()]).toEqual([...once.state.entries()]);
  });

  it("takes a tolerance of its own, including zero", () => {
    const strict = applyResizeBatch(baseline.state, [size("trigger", 120.1, 40)], plan, { tolerance: 0 });
    expect(strict.resized).toEqual(["trigger"]);
    const nonsense = applyResizeBatch(baseline.state, [size("trigger", 120.1, 40)], plan, {
      tolerance: Number.NaN,
    });
    expect(nonsense.resized).toEqual([]);
  });

  it("does not mutate the state it was given", () => {
    const before: ResizeState = new Map(baseline.state);
    applyResizeBatch(before, [size("trigger", 500, 40)], plan);
    expect(before.get("trigger")).toEqual({ width: 120, height: 40 });
  });
});

describe("scrollEdges", () => {
  const box = (overrides: Partial<Parameters<typeof scrollEdges>[0]> = {}) => ({
    scrollTop: 0,
    scrollHeight: 1000,
    clientHeight: 500,
    scrollLeft: 0,
    scrollWidth: 500,
    clientWidth: 500,
    ...overrides,
  });

  it("answers the top of a long list", () => {
    expect(scrollEdges(box())).toEqual({
      atTop: true,
      atBottom: false,
      atStart: true,
      atEnd: true,
      scrollsVertically: true,
      scrollsHorizontally: false,
    });
  });

  it("answers the middle of a long list", () => {
    expect(scrollEdges(box({ scrollTop: 250 }))).toEqual({
      atTop: false,
      atBottom: false,
      atStart: true,
      atEnd: true,
      scrollsVertically: true,
      scrollsHorizontally: false,
    });
  });

  it("is at the bottom at the exact end", () => {
    expect(scrollEdges(box({ scrollTop: 500 })).atBottom).toBe(true);
  });

  it("is at the bottom when the content fits, because there is nothing below", () => {
    const short = scrollEdges(box({ scrollHeight: 400, clientHeight: 500 }));
    expect(short.atBottom).toBe(true);
    expect(short.scrollsVertically).toBe(false);
  });

  it("absorbs the fraction a device pixel ratio leaves at the end", () => {
    expect(scrollEdges(box({ scrollTop: 499.4 })).atBottom).toBe(true);
    expect(scrollEdges(box({ scrollTop: 499.4 }), 0).atBottom).toBe(false);
  });

  it("reads Safari's rubber-band overshoot as the top", () => {
    expect(scrollEdges(box({ scrollTop: -40 })).atTop).toBe(true);
  });

  it("treats a measurement it cannot read as zero, not as a position", () => {
    const broken = scrollEdges(box({ scrollTop: Number.NaN, scrollHeight: Number.NaN }));
    expect(broken.atTop).toBe(true);
    expect(broken.atBottom).toBe(true);
    expect(broken.scrollsVertically).toBe(false);
  });

  it("answers the horizontal edges too, including right-to-left scroll containers", () => {
    const wide = scrollEdges(box({ scrollWidth: 2000, clientWidth: 500, scrollLeft: 1500 }));
    expect(wide.atEnd).toBe(true);
    expect(wide.atStart).toBe(false);
    expect(wide.scrollsHorizontally).toBe(true);
    expect(scrollEdges(box({ scrollWidth: 2000, clientWidth: 500, scrollLeft: 900 })).atEnd).toBe(false);
  });

  it("refuses a tolerance it cannot use", () => {
    expect(scrollEdges(box({ scrollTop: 499.6 }), Number.NaN).atBottom).toBe(true);
    expect(scrollEdges(box({ scrollTop: 499.6 }), -5).atBottom).toBe(true);
  });
});
