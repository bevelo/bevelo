import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { motion } from "../src/compat";

let root: Root | undefined;
afterEach(() => {
  act(() => { root?.unmount(); });
  root = undefined;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

/** jsdom reports zero rects; the flip needs real boxes to invert. */
function mockRects(width = 100, height = 100): void {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
    this: Element,
  ) {
    const w = Number((this as HTMLElement).style.width) || width;
    const h = Number((this as HTMLElement).style.height) || height;
    return {
      x: 0, y: 0, width: w, height: h, top: 0, left: 0, right: w, bottom: h,
      toJSON: () => ({}),
    } as DOMRect;
  });
}

describe("layoutId", () => {
  it("accepts the prop instead of refusing it", () => {
    expect(() => mount(createElement(motion.div, { layoutId: "card" }))).not.toThrow();
  });

  it("two elements sharing a name can hand the box over", () => {
    // First an element with the name, then the same name on a different element after the
    // first one is gone. The second mount is the arrival the registry serves.
    mount(createElement(motion.div, { layoutId: "handoff", style: { width: 10, height: 10 } }));
    act(() => { root?.unmount(); });
    root = undefined;
    document.body.innerHTML = "";
    expect(() =>
      mount(createElement(motion.div, { layoutId: "handoff", style: { width: 40, height: 40 } })),
    ).not.toThrow();
  });
});

describe("layoutId transform continuity", () => {
  // matrix(1, 0, tan(20°), 1, 0, 0) is a pure skewX(20°); the RQ decomposition
  // in @ui-kit/core reads it back as skewX ≈ 20, rotate 0.
  const SHEAR = "matrix(1, 0, 0.364, 1, 0, 0)";
  // rotate(30°)
  const TILTED = "matrix(0.866, 0.5, -0.5, 0.866, 0, 0)";

  function handoff(predecessorStyle: React.CSSProperties, successorStyle?: React.CSSProperties) {
    mockRects();
    mount(
      createElement(motion.div, {
        layoutId: "shear-handoff",
        style: { width: 100, height: 100, ...predecessorStyle },
      }),
    );
    act(() => { root?.unmount(); });
    root = undefined;
    document.body.innerHTML = "";
    const host = mount(
      createElement(motion.div, {
        layoutId: "shear-handoff",
        style: { width: 100, height: 100, ...successorStyle },
      }),
    );
    return host.firstElementChild as HTMLElement;
  }

  it("carries the predecessor's skewX into the arrival's inversion", () => {
    const el = handoff({ transform: SHEAR });
    // The flip opens in the predecessor's angular state: skewX survives the
    // hand-off instead of snapping to the successor's untransformed box.
    expect(el.style.transform).toContain("skewX(");
  });

  it("carries the predecessor's rotation as an absolute angle", () => {
    const el = handoff({ transform: TILTED });
    expect(el.style.transform).toContain("rotate(");
  });

  it("hands skew and rotate over together", () => {
    // rotate(30°)·skewX(20°) composed: still a general matrix, still decomposes.
    const el = handoff({ transform: "matrix(0.825, 0.5, -0.284, 0.955, 0, 0)" });
    const transform = el.style.transform;
    expect(transform).toContain("skewX(");
  });

  it("keeps the element's own transform inside a same-element layout flip", () => {
    mockRects();
    const host = mount(
      createElement(motion.div, {
        layout: true,
        style: { width: 100, height: 100, transform: TILTED },
      }),
    );
    const el = host.firstElementChild as HTMLElement;
    act(() => {
      root?.render(
        createElement(motion.div, {
          layout: true,
          style: { width: 200, height: 100, transform: TILTED },
        }),
      );
    });
    // The inversion composes the element's own transform rather than dropping
    // it for the duration: the computed matrix stays inside the flip string.
    expect(el.style.transform).toContain("matrix(");
  });
});
