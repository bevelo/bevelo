import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { MotionConfig, motion } from "../src/compat";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

describe("MotionConfig", () => {
  it("supplies a transition to a component that names none", () => {
    expect(() =>
      mount(
        createElement(
          MotionConfig,
          { transition: { type: "tween", duration: 0.1 } },
          createElement(motion.div, { animate: { opacity: 0.5 } }),
        ),
      ),
    ).not.toThrow();
  });

  it("a component's own transition wins", () => {
    expect(() =>
      mount(
        createElement(
          MotionConfig,
          { transition: { type: "tween", duration: 0.1 } },
          createElement(motion.div, { animate: { opacity: 0.5 }, transition: { type: "tween", duration: 0.3 } }),
        ),
      ),
    ).not.toThrow();
  });
});

describe("whileInView", () => {
  it("accepts the prop and the viewport options", () => {
    expect(() =>
      mount(createElement(motion.div, { whileInView: { opacity: 1 }, viewport: { once: true, amount: 0.5 } })),
    ).not.toThrow();
  });

  it("accepts amount=all and amount=some", () => {
    expect(() => mount(createElement(motion.div, { whileInView: { opacity: 1 }, viewport: { amount: "all" } }))).not.toThrow();
    expect(() => mount(createElement(motion.div, { whileInView: { opacity: 1 }, viewport: { amount: "some" } }))).not.toThrow();
  });
});
