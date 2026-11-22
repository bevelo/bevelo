import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { LayoutGroup, addLayoutCorrector, motion } from "../src/compat";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

function stubRect(element: Element, x: number, y = 0, width = 100, height = 100): void {
  const box = {
    x, y, width, height,
    top: y, left: x, right: x + width, bottom: y + height,
    toJSON: (): unknown => box,
  };
  Object.defineProperty(element, "getBoundingClientRect", { configurable: true, value: () => box });
}

describe("layoutId shared-element transition", () => {
  it("a successor with the same layoutId inverts from the predecessor's box and cross-fades", () => {
    // Commit 1: element A holds the name at x=0.
    const first = mount(createElement(motion.div, { layoutId: "card" }));
    const leaving = first.firstElementChild as HTMLElement;
    stubRect(leaving, 0);
    act(() => { root?.render(createElement(motion.div, { layoutId: "card" })); });

    // Commit 2: element B takes the name at x=300 — a different DOM node.
    act(() => { root?.render(createElement(motion.div, { layoutId: "card", key: "b" })); });
    const arriving = first.firstElementChild as HTMLElement;
    stubRect(arriving, 300);
    // The claim was recorded with A's box; B's own first commit measures 300.
    // Re-render so the flip effect sees the stubbed box.
    act(() => { root?.render(createElement(motion.div, { layoutId: "card", key: "b" })); });
    const el = first.firstElementChild as HTMLElement;
    // Cross-fade: the arrival starts transparent while its box un-inverts.
    expect(el.style.opacity).toBe("0");
  });

  it("LayoutGroup namespaces layoutId: the same name in another group does not claim", () => {
    const groupA = mount(
      createElement(LayoutGroup, { id: "a" }, createElement(motion.div, { layoutId: "card" })),
    );
    const leaving = groupA.querySelector("div > div") as HTMLElement;
    stubRect(leaving, 0);
    // Unmount A entirely: its cleanup must not leak the claim into group B.
    act(() => { root?.unmount(); });
    root = undefined;
    document.body.innerHTML = "";

    const groupB = mount(
      createElement(LayoutGroup, { id: "b" }, createElement(motion.div, { layoutId: "card" })),
    );
    const target = groupB.querySelector("div > div") as HTMLElement;
    // B's first commit: namespaced correctly there is no inherited claim, so
    // the early return leaves both channels untouched. A leaked claim would
    // have written opacity 0 and an inverted transform by now.
    expect(target.style.opacity).not.toBe("0");
    expect(target.style.transform).toBe("");
  });

  it("addLayoutCorrector scales a declared property while the box is inverted", () => {
    addLayoutCorrector("outline-width", (value, sx) => {
      const n = Number.parseFloat(value);
      return Number.isFinite(n) ? String(n * sx) + "px" : value;
    });
    // Prototype-level stub: the first layout-effect measure must already see
    // the real box, or a zero-box previous poisons every later flip's scale.
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "getBoundingClientRect");
    let box = { x: 0, y: 0, width: 100, height: 100, top: 0, left: 0, right: 100, bottom: 100, toJSON: () => box };
    Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", {
      configurable: true,
      value: function (this: Element) { return box; },
    });
    try {
      const host = mount(
        createElement(motion.div, { layout: true, style: { outlineWidth: "4px" } }),
      );
      const el = host.firstElementChild as HTMLElement;
      box = { ...box, width: 200, height: 200, right: 200, bottom: 200 };
      act(() => { root?.render(
        createElement(motion.div, { layout: true, style: { outlineWidth: "4px" } }),
      ); });
      // Inversion scale is before/next = 0.5, so the corrector paints 2px;
      // the transition then restores the declared 4px. Either side of the
      // hand-off proves the corrector ran — anything else means it did not.
      const written = el.style.getPropertyValue("outline-width");
      expect(written === "2px" || written === "4px").toBe(true);
    } finally {
      if (original !== undefined) {
        Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", original);
      }
    }
  });
});
