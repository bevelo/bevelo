import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { createManualFrameLoop } from "@ui-kit/runtime";
import { cubicBezier } from "@ui-kit/motion";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { motion, useAnimation, useMotionValue, useSpring } from "../src/compat";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

describe("text targets through value tracks", () => {
  it("writes a colour target as CSS", () => {
    const host = mount(createElement(motion.div, { animate: { color: "#000" } }));
    const el = host.firstElementChild as HTMLElement;
    // jsdom serializes the colour its own way; the channels are what matter.
    expect(el.style.color).toContain("0, 0, 0");
  });

  it("animates a percentage target into the transform", () => {
    const host = mount(createElement(motion.div, { animate: { x: "100%" } }));
    const el = host.firstElementChild as HTMLElement;
    expect(el.style.transform).toContain("100%");
  });

  it("writes a complex string target under its CSS name", () => {
    const host = mount(
      createElement(motion.div, {
        animate: { boxShadow: "0px 4px 2px rgba(0,0,0,.5)" },
      }),
    );
    const el = host.firstElementChild as HTMLElement;
    // boxShadow is camelCase in the target and box-shadow in the CSSOM: the
    // writer bridges the two, which is the whole point of this test.
    expect(el.style.boxShadow).toContain("4px");
  });

  it("keeps animating a CSS property when its target changes from number to text", () => {
    const frames = createManualFrameLoop();
    let opacity: number | string = 0;
    const tree = () => createElement(motion.div, {
      initial: false,
      animate: { opacity },
      transition: { duration: 0.1, ease: "linear" },
      frame: frames,
    });
    const host = mount(tree());
    const el = host.firstElementChild as HTMLElement;
    expect(el.style.opacity).toBe("0");

    opacity = "0.5";
    act(() => { root?.render(tree()); });
    act(() => frames.advance(16));
    act(() => frames.advance(50));
    expect(el.style.opacity).toBe("0.25");
    act(() => frames.advance(50));
    expect(el.style.opacity).toBe("0.5");
    frames.dispose();
  });

  it("keeps a property that only appears in initial", () => {
    const host = mount(createElement(motion.div, {
      initial: { boxShadow: "5px 5px 50px #e2e8f0" },
      animate: { x: 0 },
    }));
    const el = host.firstElementChild as HTMLElement;
    expect(el.style.boxShadow).toContain("50px");
    expect(el.style.boxShadow).not.toBe("none");
  });

  it("uses Motion's default easeInOut on a duration tween", () => {
    const frames = createManualFrameLoop();
    const host = mount(createElement(motion.div, {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      transition: { duration: 0.1 },
      frame: frames,
    }));
    const el = host.firstElementChild as HTMLElement;
    act(() => frames.advance(16));
    act(() => frames.advance(25));
    expect(Number(el.style.opacity)).toBeCloseTo(cubicBezier(0.42, 0, 0.58, 1)(0.25), 6);
    act(() => frames.advance(25));
    expect(Number(el.style.opacity)).toBeCloseTo(0.5, 6);
    act(() => frames.advance(50));
    expect(el.style.opacity).toBe("1");
    frames.dispose();
  });

  it("keeps delay and reverse repetition on keyframe targets", () => {
    const frames = createManualFrameLoop();
    const host = mount(createElement(motion.div, {
      animate: { x: [0, 100] },
      transition: { duration: 0.1, ease: "linear", delay: 0.05, repeat: 1, repeatType: "reverse" },
      frame: frames,
    }));
    const el = host.firstElementChild as HTMLElement;
    const x = () => Number(/translate3d\((-?[\d.]+)px/.exec(el.style.transform)?.[1] ?? 0);
    act(() => frames.advance(16));
    act(() => frames.advance(25));
    expect(x()).toBe(0);
    act(() => frames.advance(75));
    expect(x()).toBe(50);
    act(() => frames.advance(50));
    expect(x()).toBe(100);
    act(() => frames.advance(50));
    expect(x()).toBe(50);
    act(() => frames.advance(50));
    expect(x()).toBe(0);
    frames.dispose();
  });

  it("still refuses a non-CSS value loudly", () => {
    expect(() =>
      mount(createElement(motion.div, { animate: { opacity: { nested: true } as never } })),
    ).toThrow();
  });
});

describe("MotionValues in style", () => {
  it("writes a facade opacity straight to the element, no React render", () => {
    let renders = 0;
    let mv: ReturnType<typeof useMotionValue> | undefined;
    function Host() {
      renders += 1;
      mv = useMotionValue(0.2);
      return createElement(motion.div, { style: { opacity: mv } });
    }
    const host = mount(createElement(Host));
    const el = host.firstElementChild as HTMLElement;
    expect(el.style.opacity).toBe("0.2");
    const before = renders;
    act(() => { mv?.set(0.9); });
    expect(el.style.opacity).toBe("0.9");
    expect(renders).toBe(before);
  });

  it("composes transform facades into the one transform string", () => {
    let x: ReturnType<typeof useMotionValue> | undefined;
    let scale: ReturnType<typeof useMotionValue> | undefined;
    function Host() {
      x = useMotionValue(10);
      scale = useMotionValue(2);
      return createElement(motion.div, { style: { x, scale } });
    }
    const host = mount(createElement(Host));
    const el = host.firstElementChild as HTMLElement;
    expect(el.style.transform).toContain("translate3d(10px");
    expect(el.style.transform).toContain("scale(2)");
    act(() => { x?.set(50); });
    expect(el.style.transform).toContain("translate3d(50px");
  });

  it("refuses a facade on a property the stage already animates", () => {
    function Host() {
      const mv = useMotionValue(0);
      return createElement(motion.div, { animate: { x: 100 }, style: { x: mv } });
    }
    expect(() => mount(createElement(Host))).toThrow();
  });
});

describe("useAnimation controls", () => {
  it("start() drives a subscribed component's variant and resolves on settle", async () => {
    let controls: ReturnType<typeof import("../src/compat").useAnimation> | undefined;
    const frames = createManualFrameLoop();
    function Host() {
      controls = useAnimation();
      return createElement(motion.div, {
        animate: controls,
        variants: { hidden: { opacity: 0 }, visible: { opacity: 1 } },
        initial: "hidden",
        transition: { type: "tween", duration: 0.05 },
        frame: frames,
      });
    }
    const host = mount(createElement(Host));
    const el = host.firstElementChild as HTMLElement;
    expect(el.style.opacity).toBe("0");
    let done = false;
    act(() => { void controls?.start("visible").then(() => { done = true; }); });
    act(() => frames.advance(16));
    act(() => frames.advance(50));
    act(() => frames.advance(16));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(el.style.opacity).toBe("1");
    expect(done).toBe(true);
    frames.dispose();
  });
});
