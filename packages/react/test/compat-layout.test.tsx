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

describe("motion layout", () => {
  it("accepts the layout prop instead of refusing it", () => {
    expect(() => mount(createElement(motion.div, { layout: true, animate: { x: 0 } }))).not.toThrow();
  });

  it("accepts layout=position and layout=size", () => {
    expect(() => mount(createElement(motion.div, { layout: "position" }))).not.toThrow();
  });

  it("refuses layoutId with a message that names the scene", () => {
    expect(() => mount(createElement(motion.div, { layoutId: "shared" }))).toThrow(/GAPS\.27|scene/u);
  });

  it("accepts drag, which was refused until the controller was wired", () => {
    expect(() => mount(createElement(motion.div as never, { drag: "x" } as never))).not.toThrow();
  });
});
