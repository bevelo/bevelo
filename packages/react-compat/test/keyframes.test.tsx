import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { motion, useMotionValue } from "../src/motion";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

function translateXOf(el: HTMLElement): number {
  // The writer composes transforms as translate3d(x, y, z) — x is the first lane.
  const match = /translate3d\((-?[\d.]+)(px)?/.exec(el.style.transform);
  if (match === null) return 0;
  return Number(match[1]);
}

async function frames(count: number): Promise<void> {
  for (let i = 0; i < count; i++) {
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
  }
}

describe("keyframe sequences in the animate prop", () => {
  it("plays the stops in order and rests on the last", async () => {
    const host = mount(
      createElement(motion.div, {
        animate: { x: [0, 100, 50] },
        transition: { duration: 0.6, ease: "linear" },
      }),
    );
    const el = host.firstElementChild as HTMLElement;

    // Sample through the flight: the middle stop (100) must be passed — a
    // plain 0→50 tween could never exceed the resting value.
    let peak = 0;
    for (let i = 0; i < 40; i++) {
      await frames(1);
      peak = Math.max(peak, translateXOf(el));
    }
    expect(peak).toBeGreaterThan(60);

    // And it lands exactly on the last stop.
    await frames(20);
    expect(translateXOf(el)).toBe(50);
  });

  it("replays when the sequence changes even with the same last stop", async () => {
    function Host({ stops }: { stops: readonly number[] }) {
      return createElement(motion.div, {
        animate: { x: stops },
        transition: { duration: 0.4, ease: "linear" },
      });
    }
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);

    act(() => { root?.render(createElement(Host, { stops: [0, 100, 50] })); });
    const el = host.firstElementChild as HTMLElement;
    await frames(45);
    expect(translateXOf(el)).toBe(50);

    // Same last stop, different middle: the signature change must replay.
    act(() => { root?.render(createElement(Host, { stops: [0, -100, 50] })); });
    let trough = 0;
    for (let i = 0; i < 30; i++) {
      await frames(1);
      trough = Math.min(trough, translateXOf(el));
    }
    expect(trough).toBeLessThan(-60);
    await frames(15);
    expect(translateXOf(el)).toBe(50);
  });

  it("honours transition.times stop positions", async () => {
    const host = mount(
      createElement(motion.div, {
        animate: { x: [0, 100, 50] },
        transition: { duration: 0.5, ease: "linear", times: [0, 0.8, 1] },
      }),
    );
    const el = host.firstElementChild as HTMLElement;

    // At ~40% of the flight the default spread would already be past the
    // middle stop's 50% mark; with times [0, .8, 1] the peak is still ahead.
    // Sample early: the value should still be climbing toward 100, well under it.
    let earlyPeak = 0;
    for (let i = 0; i < 12; i++) {
      await frames(1);
      earlyPeak = Math.max(earlyPeak, translateXOf(el));
    }
    expect(earlyPeak).toBeGreaterThan(0);
    expect(earlyPeak).toBeLessThan(70);

    // And it still lands on the last stop.
    await frames(45);
    expect(translateXOf(el)).toBe(50);
  });

  it("accepts a per-segment ease list on a keyframe target", async () => {
    const host = mount(
      createElement(motion.div, {
        animate: { x: [0, 100, 50] },
        transition: { duration: 0.5, ease: ["easeIn", "easeOut"] },
      }),
    );
    const el = host.firstElementChild as HTMLElement;
    // The list is per-segment: segment 1 eases in, segment 2 eases out. The
    // flight still lands on the last stop — what matters is it plays at all
    // rather than refusing the array.
    await frames(50);
    expect(translateXOf(el)).toBe(50);
  });

  it("animates toward a MotionValue facade's current read", async () => {
    let mv: ReturnType<typeof useMotionValue> | undefined;
    function Host() {
      mv = useMotionValue(80);
      return createElement(motion.div, {
        animate: { x: mv as never },
        transition: { duration: 0.3, ease: "linear" },
      });
    }
    const host = mount(createElement(Host));
    const el = host.firstElementChild as HTMLElement;
    await frames(40);
    expect(translateXOf(el)).toBe(80);
  });

  it("accepts CSS text stops but refuses an object stop loudly", () => {
    expect(() =>
      mount(
        createElement(motion.div, {
          animate: { x: [0, { nested: true }, 50] as never },
        }),
      ),
    ).toThrow(/neither a finite number, CSS text, nor null/);
  });

  it("refuses an empty sequence loudly", () => {
    expect(() =>
      mount(
        createElement(motion.div, {
          animate: { x: [] as never },
        }),
      ),
    ).toThrow(/empty keyframe/);
  });
});
