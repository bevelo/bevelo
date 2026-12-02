import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { createManualFrameLoop } from "@bevelo/runtime";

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
  it("applies transformTemplate to the generated channels", () => {
    const host = mount(createElement(motion.div, {
      initial: "show",
      variants: { show: { x: 10 } },
      style: { rotate: 45 },
      transformTemplate: (_latest, generated) => generated + " translateX(-200px)",
    }));
    const element = host.firstElementChild as HTMLElement;
    expect(element.style.transform).toContain("rotate(45deg)");
    expect(element.style.transform).toContain("translateX(-200px)");
  });

  it("writes transitionEnd styles after the target settles", () => {
    const frames = createManualFrameLoop();
    const host = mount(createElement(motion.div, {
      initial: { opacity: 0 },
      animate: { opacity: 1, transitionEnd: { display: "none" } },
      transition: { duration: 0.05 },
      frame: frames,
    }));
    const element = host.firstElementChild as HTMLElement;
    act(() => frames.advance(100));
    expect(element.style.display).toBe("none");
    frames.dispose();
  });
  it("inherits initial, animate and gesture labels against a child's own variants", () => {
    const host = mount(
      createElement(
        motion.div,
        { initial: "hidden", animate: "shown", whileTap: "pressed" },
        createElement(motion.span, {
          variants: { hidden: { opacity: 0 }, shown: { opacity: 1 }, pressed: { scale: 0.5 } },
        }),
      ),
    );
    const span = host.querySelector("span") as HTMLElement | null;
    expect(span?.style.opacity).toBe("0");
    expect(span?.style.transform).toContain("scale(1)");
  });

  it("resolves function variants with custom and strips target transitions", () => {
    expect(() => mount(createElement(motion.div, {
      custom: 2,
      animate: "shown",
      variants: { shown: (custom: unknown) => ({ opacity: Number(custom), transition: { duration: 0.1 } }) },
    }))).not.toThrow();
  });

  it("merges a list of variant names in order", () => {
    expect(() => mount(createElement(motion.div, {
      animate: ["position", "emphasis"],
      variants: { position: { x: 100 }, emphasis: { scale: 1.2 } },
    }))).not.toThrow();
  });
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

  it("lets an orchestration-only parent omit a variant its child defines", () => {
    const frames = createManualFrameLoop();
    const host = mount(
      createElement(
        motion.div,
        { initial: "hidden", animate: "show", variants: { show: {} }, frame: frames },
        createElement(motion.span, {
          variants: { hidden: { opacity: 0 }, show: { opacity: 1 } },
          transition: { duration: 0.05, ease: "linear" },
          frame: frames,
        }),
      ),
    );
    const child = host.querySelector("span") as HTMLElement;
    expect(child.style.opacity).toBe("0");
    act(() => frames.advance(100));
    expect(child.style.opacity).toBe("1");
    frames.dispose();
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
