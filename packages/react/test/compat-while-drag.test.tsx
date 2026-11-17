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

describe("whileDrag", () => {
  it("accepts the prop alongside drag", () => {
    expect(() =>
      mount(createElement(motion.div, { drag: true, whileDrag: { scale: 1.1 } })),
    ).not.toThrow();
  });

  it("accepts a variant name for whileDrag", () => {
    expect(() =>
      mount(createElement(motion.div, {
        drag: true,
        variants: { lifted: { opacity: 0.8 } },
        whileDrag: "lifted",
      })),
    ).not.toThrow();
  });

  it("fills a dragControls handle with stop and cancel, and no start", () => {
    const controls: { stop?: () => void; cancel?: (reason?: string) => void; start?: () => void } = {};
    expect(() => mount(createElement(motion.div, { drag: true, dragControls: controls }))).not.toThrow();
    // The handle is filled once the controller exists.
    expect(typeof controls.stop).toBe("function");
    expect(typeof controls.cancel).toBe("function");
    // start() is the reference's, and is absent because the engine has no seam for it.
    expect(controls.start).toBeUndefined();
  });

  it("accepts dragMomentum, sampling the release velocity from the drag itself", () => {
    expect(() => mount(createElement(motion.div, { drag: true, dragMomentum: true }))).not.toThrow();
    expect(() => mount(createElement(motion.div, { drag: true, dragMomentum: 0.3 }))).not.toThrow();
    expect(() => mount(createElement(motion.div, { drag: true, dragMomentum: false }))).not.toThrow();
  });
});
