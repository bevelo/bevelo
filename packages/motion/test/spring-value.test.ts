/** @vitest-environment jsdom */
import { describe, expect, it } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import type { FrameJob, ManualFrameLoop } from "@bevelo/runtime";
import { solveSpring } from "../src/spring";
import { createSpringValue } from "../src/live/spring-value";
import { flip } from "../src/live/flip";

const flush = async (): Promise<void> => {
  for (let index = 0; index < 5; index += 1) await Promise.resolve();
};

/** Records which pass each callback ran in by registering probes around the subject's jobs. */
function passProbe(frame: ManualFrameLoop): { current: FrameJob["kind"] | null } {
  const probe = { current: null as FrameJob["kind"] | null };
  for (const kind of ["read", "compute", "write"] as const) {
    frame.job({ kind, beat: kind === "read" ? "measure" : kind === "compute" ? "input" : "measure", run: () => (probe.current = kind) });
  }
  return probe;
}

describe("createSpringValue", () => {
  it("samples the closed-form spring and settles exactly on the target", async () => {
    const frame = createManualFrameLoop();
    const updates: number[] = [];
    const value = createSpringValue(0, { frame, onUpdate: (v) => updates.push(v) });
    let result: boolean | null = null;
    void value.to(100).then((atRest) => (result = atRest));
    frame.advance(16);
    expect(updates).toEqual([0]);
    frame.advance(16);
    expect(updates[1]).toBeCloseTo(solveSpring({ from: 0, to: 100 }).at(0.016), 9);
    frame.advance(5000);
    await flush();
    expect(result).toBe(true);
    expect(value.value).toBe(100);
    expect(value.velocity).toBe(0);
    expect(updates.at(-1)).toBe(100);
    expect(frame.running).toBe(false);
  });

  it("calls onUpdate in the write pass", () => {
    const frame = createManualFrameLoop();
    const probe = passProbe(frame);
    const passes: (string | null)[] = [];
    const value = createSpringValue(0, { frame, onUpdate: () => passes.push(probe.current) });
    void value.to(1);
    frame.advance(64);
    expect(passes.length).toBeGreaterThan(0);
    expect(new Set(passes)).toEqual(new Set(["write"]));
  });

  it("retargets from the current value and keeps the velocity", async () => {
    const frame = createManualFrameLoop();
    const value = createSpringValue(0, { frame, onUpdate: () => {} });
    let first: boolean | null = null;
    void value.to(100).then((atRest) => (first = atRest));
    frame.advance(16 * 6);
    const at = value.value;
    const velocity = value.velocity;
    expect(velocity).toBeGreaterThan(0);
    void value.to(-100);
    await flush();
    expect(first).toBe(false);
    expect(value.value).toBe(at);
    expect(value.velocity).toBe(velocity);
    frame.advance(16);
    // The expected sample is the spring solved from the carried state, one frame on.
    expect(value.value).toBeCloseTo(solveSpring({ from: at, to: -100, velocity }).at(0.016), 6);
    expect(value.value).toBeGreaterThan(at);
  });

  it("jump sets the value with no motion and writes it in the next write pass", () => {
    const frame = createManualFrameLoop();
    const updates: number[] = [];
    const value = createSpringValue(0, { frame, onUpdate: (v) => updates.push(v) });
    value.jump(42);
    expect(value.value).toBe(42);
    expect(updates).toEqual([]);
    frame.advance(16);
    expect(updates).toEqual([42]);
  });

  it("stop halts in place and resolves the pending run with false", async () => {
    const frame = createManualFrameLoop();
    const value = createSpringValue(0, { frame, onUpdate: () => {} });
    let result: boolean | null = null;
    void value.to(1).then((atRest) => (result = atRest));
    frame.advance(48);
    const at = value.value;
    value.stop();
    frame.advance(1000);
    await flush();
    expect(result).toBe(false);
    expect(value.value).toBe(at);
  });

  it("resolves at once when already at rest on the target", async () => {
    const value = createSpringValue(3, { frame: createManualFrameLoop(), onUpdate: () => {} });
    await expect(value.to(3)).resolves.toBe(true);
  });
});

function box(x: number, y: number, width: number, height: number) {
  return { x, y, width, height };
}

describe("flip", () => {
  it("writes the inverse, then springs to identity, all in write passes, then restores the prior transform", async () => {
    const frame = createManualFrameLoop();
    const probe = passProbe(frame);
    const el = document.createElement("div");
    el.style.transform = "rotate(0deg)";
    const writes: { transform: string; pass: string | null }[] = [];
    const style = el.style;
    const set = Object.getOwnPropertyDescriptor(CSSStyleDeclaration.prototype, "transform")?.set;
    Object.defineProperty(style, "transform", {
      configurable: true,
      get: () => style.getPropertyValue("transform"),
      set: (next: string) => {
        writes.push({ transform: next, pass: probe.current });
        if (set) set.call(style, next);
        else style.setProperty("transform", next);
      },
    });

    const run = flip([{ el, from: box(100, 50, 200, 100), to: box(0, 0, 100, 50) }], { frame });
    let finished = false;
    void run.finished.then(() => (finished = true));
    expect(writes).toEqual([]);
    frame.advance(16);
    expect(writes[0]).toEqual({ transform: "translate(100px, 50px) scale(2, 2)", pass: "write" });
    expect(el.style.transformOrigin).toBe("0 0");
    frame.advance(5000);
    await flush();
    expect(finished).toBe(true);
    expect(writes.every((write) => write.pass === "write")).toBe(true);
    // The last in-flight frame is within a pixel of identity before the prior transform returns.
    const [dx, dy, sx, sy] = (writes.at(-2)!.transform.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
    expect(Math.abs(dx!)).toBeLessThan(1);
    expect(Math.abs(dy!)).toBeLessThan(1);
    expect(Math.abs(sx! - 1)).toBeLessThan(0.01);
    expect(Math.abs(sy! - 1)).toBeLessThan(0.01);
    expect(writes.at(-1)!.transform).toBe("rotate(0deg)");
    expect(el.style.transformOrigin).toBe("");
  });

  it("cancel restores the prior transform in the next write pass and resolves", async () => {
    const frame = createManualFrameLoop();
    const el = document.createElement("div");
    const run = flip([{ el, from: box(0, 40, 10, 10), to: box(0, 0, 10, 10) }], { frame });
    frame.advance(32);
    expect(el.style.transform).toContain("translate(");
    run.cancel();
    frame.advance(16);
    await expect(run.finished).resolves.toBeUndefined();
    expect(el.style.transform).toBe("");
  });

  it("resolves at once with no moves", async () => {
    await expect(flip([]).finished).resolves.toBeUndefined();
  });
});
