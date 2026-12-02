import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { createManualFrameLoop } from "@bevelo/runtime";
import { cubicBezier } from "@bevelo/motion";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { arc, motion, useAnimation, useMotionValue } from "../src/motion";
import type { MotionValueFacade } from "../src/motion";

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

  it("plays text keyframes and resolves a null first stop from the current style", () => {
    const frames = createManualFrameLoop();
    const host = mount(createElement(motion.div, {
      style: { width: 100 },
      animate: { width: [null, 50, 100] },
      transition: { duration: 0.2, ease: "linear" },
      frame: frames,
    }));
    const el = host.firstElementChild as HTMLElement;
    act(() => frames.advance(16));
    expect(el.style.width).toBe("100px");
    act(() => frames.advance(50));
    expect(el.style.width).toBe("75px");
    act(() => frames.advance(150));
    expect(el.style.width).toBe("100px");
    frames.dispose();
  });

  it("settles initial=false keyframes, then replays equal stops on a new variant", () => {
    const frames = createManualFrameLoop();
    let variant: "a" | "b" = "a";
    const variants = { a: { x: [0, 200] }, b: { x: [0, 200] } };
    const tree = () => createElement(motion.div, {
      initial: false,
      animate: variant,
      variants,
      transition: { duration: 0.2, ease: "linear" },
      frame: frames,
    });
    const host = mount(tree());
    const el = host.firstElementChild as HTMLElement;
    const x = () => Number(/translate3d\((-?[\d.]+)px/.exec(el.style.transform)?.[1] ?? 0);
    expect(x()).toBe(200);
    act(() => frames.advance(16));
    expect(x()).toBe(200);
    variant = "b";
    act(() => { root?.render(tree()); });
    act(() => frames.advance(16));
    expect(x()).toBe(0);
    act(() => frames.advance(84));
    expect(x()).toBe(84);
    act(() => frames.advance(200));
    expect(x()).toBe(200);
    frames.dispose();
  });

  it("travels x/y along the arc instead of rejecting transition.path", () => {
    const frames = createManualFrameLoop();
    const host = mount(createElement(motion.div, {
      initial: { x: 0, y: 0 },
      animate: { x: 200, y: 0 },
      transition: { duration: 0.2, ease: "linear", path: arc({ strength: 1 }) },
      frame: frames,
    }));
    const el = host.firstElementChild as HTMLElement;
    const position = () => /translate3d\((-?[\d.]+)px,\s*(-?[\d.]+)px/.exec(el.style.transform)?.slice(1).map(Number);
    act(() => frames.advance(16));
    act(() => frames.advance(84));
    expect(position()?.[0]).toBeCloseTo(84, 5);
    expect(position()?.[1]).toBeCloseTo(97.44, 5);
    act(() => frames.advance(200));
    expect(position()).toEqual([200, 0]);
    frames.dispose();
  });

  it("retargets a spring arc from its current point and composes path rotation", () => {
    const frames = createManualFrameLoop();
    let destination = 200;
    const tree = () => createElement(motion.div, {
      initial: { x: 0, y: 0 },
      animate: { x: destination, y: 0 },
      style: { rotate: 10 },
      transition: { type: "spring", stiffness: 100, damping: 10, path: arc({ strength: 1, rotate: true }) },
      frame: frames,
    });
    const host = mount(tree());
    const el = host.firstElementChild as HTMLElement;
    act(() => frames.advance(80));
    expect(el.style.transform).toContain("rotate(");
    expect(el.style.transform).toContain("rotate(10deg)");
    destination = 0;
    act(() => { root?.render(tree()); });
    act(() => frames.advance(50));
    expect(el.style.transform).toContain("translate3d(");
    act(() => frames.advance(3000));
    expect(el.style.transform).toContain("translate3d(0px, 0px, 0px)");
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
    let mv: MotionValueFacade<number> | undefined;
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
    let x: MotionValueFacade<number> | undefined;
    let scale: MotionValueFacade<number> | undefined;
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

  it("keeps a style facade's resting value until its gesture variant activates", () => {
    const frames = createManualFrameLoop();
    function Host() {
      const scale = useMotionValue(0.5);
      return createElement(motion.div, { whileTap: "pressed", frame: frames },
        createElement(motion.div, {
          id: "child",
          variants: { pressed: { scale: 1 } },
          style: { scale },
          frame: frames,
        }),
      );
    }
    const host = mount(createElement(Host));
    const child = host.querySelector("#child") as HTMLElement;
    expect(child.style.transform).toContain("scale(0.5)");
    act(() => {
      const event = new Event("pointerdown", { bubbles: true });
      Object.assign(event, { pointerId: 1, clientX: 10, clientY: 10, isPrimary: true, pointerType: "mouse", button: 0 });
      child.dispatchEvent(event);
    });
    act(() => frames.advance(50));
    expect(child.style.transform).not.toContain("scale(0.5)");
    frames.dispose();
  });

  it("mirrors an animated track into its facade and the shared transform", () => {
    const frames = createManualFrameLoop();
    let mv: MotionValueFacade<number> | undefined;
    function Host() {
      mv = useMotionValue(0);
      return createElement(motion.div, { initial: { x: 0 }, animate: { x: 100 }, style: { x: mv }, frame: frames, transition: { duration: 0.1, ease: "linear" } });
    }
    const host = mount(createElement(Host));
    const el = host.firstElementChild as HTMLElement;
    act(() => frames.advance(50));
    expect(mv!.get()).toBeGreaterThan(0);
    expect(mv!.get()).toBeLessThan(100);
    act(() => frames.advance(70));
    expect(mv!.get()).toBe(100);
    expect(el.style.transform).toContain("translate3d(100px");
    frames.dispose();
  });
});

describe("useAnimation controls", () => {
  it("start() drives a subscribed component's variant and resolves on settle", async () => {
    let controls: ReturnType<typeof import("../src/motion").useAnimation> | undefined;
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
    expect(host.firstElementChild).toBe(el);
    expect(el.style.opacity).toBe("1");
    expect(done).toBe(true);
    frames.dispose();
  });
});
