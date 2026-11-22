import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { createManualFrameLoop } from "@ui-kit/runtime";
import { AnimatePresence, motion } from "../src/compat";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

const parentVariants = {
  open: { opacity: 1, transition: { duration: 0.1, when: "beforeChildren" } },
  closed: { opacity: 0, transition: { duration: 0.1, when: "afterChildren", delayChildren: 0.1 } },
};
const childVariants = {
  open: { opacity: 1 },
  closed: { opacity: 0 },
};

function child(index: number, frames: ReturnType<typeof createManualFrameLoop>) {
  return createElement(motion.li, { key: index, variants: childVariants, frame: frames });
}

describe("AnimatePresence variant inheritance", () => {
  it("inherits the parent's initial variant through the tree", () => {
    const frames = createManualFrameLoop();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        createElement(
          AnimatePresence,
          null,
          createElement(
            motion.ul,
            {
              key: "list",
              initial: "closed",
              animate: "open",
              variants: parentVariants,
              frame: frames,
            },
            child(0, frames),
            child(1, frames),
          ),
        ),
      );
    });
    const children = host.querySelectorAll("li");
    expect((children[0] as HTMLElement).style.opacity).toBe("0");
    expect((children[1] as HTMLElement).style.opacity).toBe("0");
    frames.dispose();
  });

  it("runs child exit variants before the parent's afterChildren exit", async () => {
    const frames = createManualFrameLoop();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    const tree = (visible: boolean) => createElement(
      AnimatePresence,
      { initial: false, frame: frames },
      visible && createElement(
        motion.ul,
        {
          key: "list",
          initial: "closed",
          animate: "open",
          exit: "closed",
          variants: parentVariants,
          frame: frames,
        },
        child(0, frames),
        child(1, frames),
      ),
    );
    act(() => { root?.render(tree(true)); });
    act(() => frames.advance(50));
    act(() => { root?.render(tree(false)); });
    const parent = host.querySelector("ul") as HTMLElement;
    const children = host.querySelectorAll("li");
    act(() => frames.advance(16));
    act(() => frames.advance(150));
    expect(parent.style.opacity).toBe("1");
    expect(Number((children[0] as HTMLElement).style.opacity)).toBeLessThan(1);
    expect(Number((children[1] as HTMLElement).style.opacity)).toBeLessThan(1);

    await act(async () => {
      frames.advance(400);
      frames.advance(16);
      await Promise.resolve();
    });
    expect(host.querySelectorAll("li")).toHaveLength(0);
    frames.dispose();
  });
});
