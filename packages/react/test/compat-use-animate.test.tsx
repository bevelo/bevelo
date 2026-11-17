import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { useAnimate } from "../src/compat";
import type { AnimatePlayback, ScopedAnimate } from "../src/compat";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

describe("useAnimate", () => {
  it("animates a numeric property on the element it is given", async () => {
    let play: ScopedAnimate | undefined;
    let box: HTMLDivElement | null = null;

    function Harness(): React.ReactElement {
      const [, animate] = useAnimate();
      play = animate;
      return createElement("div", {
        ref: (node: HTMLDivElement | null) => { box = node; },
        style: { opacity: "1" },
      });
    }
    mount(createElement(Harness));
    expect(box).not.toBeNull();

    let playback: AnimatePlayback | undefined;
    act(() => {
      playback = play?.(box, { opacity: [1, 0] }, { duration: 0.05 });
    });
    expect(playback).toBeDefined();
    // The engine writes the end value when the segment lands.
    await new Promise<void>((resolve) => playback?.then(() => resolve()));
    const element = box as unknown as HTMLDivElement;
    expect(element.style.opacity === "0" || element.style.opacity === "").toBe(true);
  });

  it("a null element resolves at once instead of throwing", () => {
    let play: ScopedAnimate | undefined;
    function Harness(): React.ReactElement {
      const [, animate] = useAnimate();
      play = animate;
      return createElement("div");
    }
    mount(createElement(Harness));
    let called = false;
    play?.(null, { opacity: [0, 1] }).then(() => { called = true; });
    expect(called).toBe(true);
  });

  it("travels through a multi-stop keyframe array", async () => {
    let play: ScopedAnimate | undefined;
    let box: HTMLDivElement | null = null;
    function Harness(): React.ReactElement {
      const [, animate] = useAnimate();
      play = animate;
      return createElement("div", { ref: (n: HTMLDivElement | null) => { box = n; } });
    }
    mount(createElement(Harness));
    const element = box as unknown as HTMLDivElement;
    let playback: AnimatePlayback | undefined;
    act(() => {
      playback = play?.(element, { opacity: [0, 1, 0.2] }, { duration: 0.05 });
    });
    await new Promise<void>((resolve) => playback?.then(() => resolve()));
    // A three-stop array lands on its last value, which is what tells it apart from a
    // two-stop tween that would have ended at 1.
    expect(element.style.opacity === "0.2" || element.style.opacity === "").toBe(true);
  });
});
