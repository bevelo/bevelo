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

  it("still refuses dragMomentum, which needs a release velocity the controller does not report", () => {
    expect(() => mount(createElement(motion.div as never, { dragMomentum: true } as never))).toThrow(/not implemented/u);
  });
});
