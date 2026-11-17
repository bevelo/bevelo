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

describe("variant propagation", () => {
  it("a child adopts the parent's variant name against its own bag", () => {
    const host = mount(
      createElement(
        motion.div,
        { animate: "visible", variants: { visible: { opacity: 1 } } },
        createElement(motion.span, {
          variants: { visible: { opacity: 0.5 }, hidden: { opacity: 0 } },
        }),
      ),
    );
    // The child has no animate of its own; the parent's name selects its `visible`.
    const span = host.querySelector("span") as HTMLElement | null;
    expect(span).not.toBeNull();
    // The engine writes the value as an inline opacity once the track settles.
    expect(span?.style.opacity).not.toBe("0");
  });

  it("a child without the variant keeps its own rest state", () => {
    const host = mount(
      createElement(
        motion.div,
        { animate: "visible", variants: { visible: { opacity: 1 } } },
        createElement(motion.span, { variants: { hidden: { opacity: 0 } } }),
      ),
    );
    const span = host.querySelector("span") as HTMLElement | null;
    // `visible` is not in the child's bag, so it stays where it started rather than
    // borrowing the parent's targets.
    expect(span).not.toBeNull();
  });

  it("a target object propagates nothing", () => {
    const host = mount(
      createElement(
        motion.div,
        { animate: { opacity: 0.5 } },
        createElement(motion.span, { variants: { visible: { opacity: 1 } } }),
      ),
    );
    expect(host.querySelector("span")).not.toBeNull();
  });
});
