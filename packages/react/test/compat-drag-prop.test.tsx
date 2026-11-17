import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { motion } from "../src/compat";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

describe("drag prop", () => {
  it("accepts drag instead of refusing it", () => {
    expect(() => mount(createElement(motion.div, { drag: true }))).not.toThrow();
  });

  it("accepts drag=x with constraints and callbacks", () => {
    expect(() =>
      mount(createElement(motion.div, {
        drag: "x",
        dragConstraints: { left: -100, right: 100 },
        dragElastic: 0.2,
        onDragStart: () => undefined,
        onDrag: () => undefined,
        onDragEnd: () => undefined,
      })),
    ).not.toThrow();
  });

  it("accepts dragMomentum, which throws with the engine's inertia segment", () => {
    expect(() => mount(createElement(motion.div as never, { drag: true, dragMomentum: 0.5 } as never))).not.toThrow();
  });

  it("accepts dragSnapToOrigin, which springs the element home on the engine's spring", () => {
    // It used to be refused as "a policy the host composes". It is the reference's prop, the
    // engine's spring is the right curve for it, and the behaviour is pinned in
    // compat-snap-to-origin.test.tsx.
    expect(() => mount(createElement(motion.div as never, { drag: true, dragSnapToOrigin: true } as never))).not.toThrow();
  });

  it("still refuses dragListener, which this bridge replaces with its own pipeline", () => {
    expect(() => mount(createElement(motion.div as never, { drag: true, dragListener: false } as never))).toThrow(/not implemented/u);
  });
});
