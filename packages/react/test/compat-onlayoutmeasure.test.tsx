import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { motion } from "../src/compat";
import type { LayoutSnapshot } from "@ui-kit/motion";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

describe("onLayoutMeasure", () => {
  it("fires with the measured box on each measured commit", () => {
    const measured: LayoutSnapshot[] = [];
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);

    const box = { x: 0, y: 0, width: 100, height: 40 };
    const render = (): void => {
      act(() => {
        root?.render(
          createElement(motion.div, {
            layout: true,
            id: "measure-box",
            onLayoutMeasure: (snapshot: LayoutSnapshot) => measured.push(snapshot),
          }),
        );
      });
      const el = document.getElementById("measure-box") as HTMLElement;
      Object.defineProperty(el, "getBoundingClientRect", {
        configurable: true,
        value: () => ({ ...box, top: box.y, left: box.x, right: box.x + box.width, bottom: box.y + box.height }),
      });
    };

    // First commit measures whatever the DOM says (zeros in jsdom); the stub
    // goes on before the second commit, which is the one with a real box.
    render();
    expect(measured.length).toBeGreaterThanOrEqual(1);

    box.x = 30;
    render();
    const last = measured[measured.length - 1];
    expect(last?.rect.width).toBe(100);
    expect(last?.rect.height).toBe(40);
    expect(last?.rect.x).toBe(30);
  });
});
