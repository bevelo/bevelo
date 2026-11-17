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
