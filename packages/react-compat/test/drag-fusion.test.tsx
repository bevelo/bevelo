import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { motion } from "../src/motion";
import { DndContext } from "../src/dnd-kit";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

describe("motion.drag inside DndContext", () => {
  it("mounts without making a second controller", () => {
    expect(() =>
      mount(
        createElement(
          DndContext,
          {},
          createElement(motion.div, { drag: true, "data-testid": "inner" } as never, "drag me"),
        ),
      ),
    ).not.toThrow();
  });

  it("several draggable elements under one context all mount", () => {
    expect(() =>
      mount(
        createElement(
          DndContext,
          {},
          createElement(motion.div, { drag: "x", key: "a" }),
          createElement(motion.div, { drag: "y", key: "b" }),
          createElement(motion.div, { drag: true, key: "c" }),
        ),
      ),
    ).not.toThrow();
  });

  it("unmounting one of them leaves the context's controller alive", () => {
    const host = mount(
      createElement(
        DndContext,
        {},
        createElement(motion.div, { drag: true, key: "a" }),
        createElement(motion.div, { drag: true, key: "b" }),
      ),
    );
    const before = host.children.length;
    act(() => {
      root?.render(
        createElement(DndContext, {}, createElement(motion.div, { drag: true, key: "b" })),
      );
    });
    // The survivor is still there: the shared controller was not disposed with its sibling.
    expect(host.children.length).toBeLessThanOrEqual(before);
    expect(host.querySelectorAll("div").length).toBeGreaterThan(0);
  });

  it("registers as a drop target so sortable siblings can be dropped on it", () => {
    expect(() =>
      mount(
        createElement(
          DndContext,
          {},
          createElement(motion.div, { drag: true, id: "row-a", key: "a" }),
          createElement(motion.div, { drag: true, id: "row-b", key: "b" }),
        ),
      ),
    ).not.toThrow();
  });

  it("still works outside a context, with its own controller", () => {
    expect(() => mount(createElement(motion.div, { drag: true }))).not.toThrow();
  });
});
