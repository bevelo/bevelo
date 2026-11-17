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

  it("still refuses dragMomentum, which needs the inertia launcher this wiring does not use", () => {
    expect(() => mount(createElement(motion.div as never, { dragMomentum: true } as never))).toThrow(/not implemented/u);
  });
});
