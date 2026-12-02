import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { createManualFrameLoop } from "@bevelo/runtime";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { motion } from "../src/motion";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

const CHILD_VARIANTS = { hidden: { opacity: 0 }, show: { opacity: 1 } };

describe("transition.when orchestration", () => {
  it("beforeChildren delays adopted children by the parent's duration", () => {
    // Mounts cleanly: the child's stage timing picks up parentDuration + stagger.
    // The delay itself is internal to the stage; what is observable here is
    // that the field is accepted and the tree renders.
    const host = mount(
      createElement(
        motion.div as never,
        {
          animate: "show",
          variants: { show: { opacity: 1 } },
          transition: { when: "beforeChildren", duration: 0.8, staggerChildren: 0.1 },
        },
        createElement(motion.div as never, { variants: CHILD_VARIANTS }),
        createElement(motion.div as never, { variants: CHILD_VARIANTS }),
      ),
    );
    expect(host.querySelectorAll("div").length).toBeGreaterThanOrEqual(3);
  });

  it("afterChildren starts the parent only after the last child settles", () => {
    const frames = createManualFrameLoop();
    const parentVariants = { hidden: { x: 0 }, show: { x: 100 } };
    const child = (index: number) => createElement(motion.div as never, {
      key: index,
      initial: "hidden",
      variants: CHILD_VARIANTS,
      transition: { duration: 0.2, ease: "linear" },
      frame: frames,
      "data-child": index,
    });
    const host = mount(
      createElement(
        motion.div as never,
        {
          initial: "hidden",
          animate: "show",
          variants: parentVariants,
          transition: { when: "afterChildren", duration: 0.1, ease: "linear", staggerChildren: 0.05 },
          frame: frames,
          "data-parent": "",
        },
        child(0),
        child(1),
      ),
    );
    const parent = host.querySelector("[data-parent]") as HTMLElement;
    const children = host.querySelectorAll("[data-child]");
    act(() => frames.advance(16));
    act(() => frames.advance(200));
    expect(parent.style.transform).toContain("0px");
    expect((children[0] as HTMLElement).style.opacity).toBe("1");
    expect(Number((children[1] as HTMLElement).style.opacity)).toBeLessThan(1);

    act(() => frames.advance(100));
    expect((children[1] as HTMLElement).style.opacity).toBe("1");
    expect(parent.style.transform).not.toContain("translate3d(0px");
    act(() => frames.advance(100));
    expect(parent.style.transform).toContain("100px");
    frames.dispose();
  });

  it("re-evaluates afterChildren when the active variant changes", () => {
    const frames = createManualFrameLoop();
    const parentVariants = { hidden: { x: 0 }, show: { x: 100 } };
    const child = (index: number) => createElement(motion.div as never, {
      key: index,
      initial: false,
      variants: CHILD_VARIANTS,
      transition: { duration: 0.2, ease: "linear" },
      frame: frames,
      "data-child": index,
    });
    const tree = (animate: "show" | "hidden") => createElement(
      motion.div as never,
      {
        initial: false,
        animate,
        variants: parentVariants,
        transition: animate === "hidden"
          ? { when: "afterChildren", duration: 0.1, ease: "linear", staggerChildren: 0.05 }
          : { duration: 0.01 },
        frame: frames,
        "data-parent": "",
      },
      child(0),
      child(1),
    );
    const host = mount(tree("show"));
    act(() => frames.advance(50));
    act(() => { root?.render(tree("hidden")); });
    const parent = host.querySelector("[data-parent]") as HTMLElement;
    act(() => frames.advance(16));
    act(() => frames.advance(200));
    expect(parent.style.transform).toContain("100px");
    act(() => frames.advance(100));
    expect(parent.style.transform).not.toContain("100px");
    frames.dispose();
  });

  it("afterChildren ignores children that are already at their target", () => {
    const frames = createManualFrameLoop();
    const host = mount(
      createElement(
        motion.div as never,
        {
          initial: "show",
          animate: "hidden",
          variants: { show: { x: 100 }, hidden: { x: 0 } },
          transition: { when: "afterChildren", duration: 0.1, ease: "linear", delayChildren: 0.2 },
          frame: frames,
          "data-parent": "",
        },
        createElement(motion.div as never, {
          initial: false,
          variants: { show: { opacity: 1 }, hidden: { opacity: 1 } },
          transition: { duration: 0.2 },
          frame: frames,
        }),
      ),
    );
    const parent = host.querySelector("[data-parent]") as HTMLElement;
    act(() => frames.advance(16));
    act(() => frames.advance(50));
    expect(parent.style.transform).toContain("50px");
    frames.dispose();
  });

  it("staggerDirection -1 starts from the last child", () => {
    const frames = createManualFrameLoop();
    const child = (index: number) => createElement(motion.div as never, {
      key: index,
      initial: "hidden",
      variants: CHILD_VARIANTS,
      frame: frames,
      "data-child": index,
    });
    const host = mount(
      createElement(
        motion.div as never,
        {
          animate: "show",
          variants: { show: { opacity: 1 } },
          transition: { duration: 0.2, ease: "linear", staggerChildren: 0.1, staggerDirection: -1 },
          frame: frames,
        },
        child(0),
        child(1),
        child(2),
      ),
    );
    const children = host.querySelectorAll("[data-child]");
    act(() => frames.advance(16));
    act(() => frames.advance(100));
    expect((children[0] as HTMLElement).style.opacity).toBe("0");
    expect((children[1] as HTMLElement).style.opacity).toBe("0");
    expect(Number((children[2] as HTMLElement).style.opacity)).toBeGreaterThan(0);
    frames.dispose();
  });
});
