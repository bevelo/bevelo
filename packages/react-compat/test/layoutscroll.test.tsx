import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { motion } from "../src/motion";
import type { LayoutSnapshot } from "@bevelo/motion";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

describe("layoutScroll", () => {
  it("measures layout children in content space: scroll adds back into the box", () => {
    const measured: LayoutSnapshot[] = [];
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);

    // The child's viewport box is fixed; the scroller's scrollTop is what moves.
    const render = (): void => {
      act(() => {
        root?.render(
          createElement(
            motion.div,
            { layoutScroll: true, id: "scroller" },
            createElement(motion.div, {
              layout: true,
              id: "child",
              onLayoutMeasure: (snapshot: LayoutSnapshot) => measured.push(snapshot),
            }),
          ),
        );
      });
      const child = document.getElementById("child") as HTMLElement;
      Object.defineProperty(child, "getBoundingClientRect", {
        configurable: true,
        value: () => ({ x: 10, y: 20, width: 50, height: 30, top: 20, left: 10, right: 60, bottom: 50 }),
      });
    };

    render();
    const scroller = document.getElementById("scroller") as HTMLElement;
    scroller.scrollTop = 0;

    // Scroll down 40px and re-commit: the child's content-space box must read
    // viewport.y + scrollTop = 60 — a pure scroll is not a layout change.
    scroller.scrollTop = 40;
    render();
    const last = measured[measured.length - 1];
    expect(last?.rect.y).toBe(60);
    expect(last?.rect.x).toBe(10);
  });
});
