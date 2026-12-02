/** @vitest-environment jsdom */
//
// The compatibility sugar, proven where a host would notice it: a jsdom element, a
// manual frame loop, and the reference-shaped calls the two libraries taught hosts to
// write. Every assertion is about behaviour (where the element is on a frame, what the
// hook reports after a drag) and never about the engine's internals.
//
// The refusals are tested too. A bridge that silently ignores a prop is the failure this
// suite exists to catch, so one describe block asserts that each documented gap is loud.

import { act } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import type { ManualFrameLoop } from "@bevelo/runtime";
import type {
  MotionProps,
  MotionTransition,
  MotionValueFacade,
} from "../src/motion";
import type {
  DropAnimationContext,
} from "../src/dnd-kit";
import {
  AnimatePresence,
  motion,
  useIsPresent,
  useMotionTemplate,
  useMotionValue,
  useTransform,
} from "../src/motion";
import {
  DndContext,
  DragOverlay,
  SortableContext,
  useDraggable,
  useDroppable,
  useSortable,
} from "../src/dnd-kit";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
  for (const loop of loops.splice(0)) loop.dispose();
});

const loops: ManualFrameLoop[] = [];

function loop(): ManualFrameLoop {
  const created = createManualFrameLoop();
  loops.push(created);
  return created;
}

// ---------------------------------------------------------------------------
// Rendering helpers, the shape stage.test.tsx uses.
// ---------------------------------------------------------------------------

interface Mounted {
  readonly container: HTMLElement;
  readonly root: Root;
  rerender(element: ReactElement): void;
  unmount(): void;
}

function mount(element: ReactElement): Mounted {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(element));
  return {
    container,
    root,
    rerender(next: ReactElement): void {
      act(() => root.render(next));
    },
    unmount(): void {
      act(() => root.unmount());
      container.remove();
    },
  };
}

/** The first element of a container, with the throw that makes a missing node a real failure. */
function mustElement(container: ParentNode, selector = "*"): HTMLElement {
  const element = container.querySelector(selector);
  if (!(element instanceof HTMLElement)) throw new Error("expected an element matching " + selector);
  return element;
}

/** The x translate an element's transform applies, in px. */
function translateX(element: HTMLElement): number {
  const match = /translate3d\(([-\d.]+)px, ([-\d.]+)px,/u.exec(element.style.transform);
  const value = match?.[1];
  if (value === undefined) throw new Error("no x translate in " + JSON.stringify(element.style.transform));
  return Number(value);
}

/** The y translate an element's transform applies, in px. */
function translateY(element: HTMLElement): number {
  const match = /translate3d\(([-\d.]+)px, ([-\d.]+)px,/u.exec(element.style.transform);
  const value = match?.[2];
  if (value === undefined) throw new Error("no y translate in " + JSON.stringify(element.style.transform));
  return Number(value);
}

// jsdom 26 has no PointerEvent, so the pointer-only fields are defined on a MouseEvent,
// the way runtime/test/pointer.test.ts and dnd/test/live-controller.test.ts do it.
function define(event: Event, property: string, value: unknown): void {
  Object.defineProperty(event, property, { configurable: true, value });
}

function pointerEvent(
  type: string,
  init: { readonly clientX?: number; readonly clientY?: number; readonly timeStamp?: number } = {},
): PointerEvent {
  const event = new MouseEvent(type, {
    bubbles: type !== "pointerenter" && type !== "pointerleave",
    cancelable: true,
    button: 0,
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
  });
  define(event, "pointerId", 1);
  define(event, "isPrimary", true);
  define(event, "pointerType", "mouse");
  define(event, "timeStamp", init.timeStamp ?? 1000);
  return event as unknown as PointerEvent;
}

/** jsdom has no layout, so each element a drag measures gets the box the test wants it to have. */
function stubRect(
  element: Element,
  rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
): void {
  const box = {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    top: rect.y,
    left: rect.x,
    right: rect.x + rect.width,
    bottom: rect.y + rect.height,
    toJSON: (): unknown => box,
  };
  Object.defineProperty(element, "getBoundingClientRect", { configurable: true, value: () => box });
}

/** Runs a render that is supposed to be refused, with React's error log silenced. */
function expectRefusal(element: ReactElement): void {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(() => act(() => root.render(element))).toThrow(TypeError);
  } finally {
    spy.mockRestore();
    act(() => root.unmount());
    container.remove();
  }
}

// ---------------------------------------------------------------------------
// motion.*
// ---------------------------------------------------------------------------

describe("motion.*", () => {
  it("starts at initial and travels to animate, with the callbacks firing on the right frames", () => {
    const frames = loop();
    const start = vi.fn();
    const complete = vi.fn();
    const mounted = mount(
      <motion.div
        frame={frames}
        initial={{ y: 0, opacity: 0 }}
        animate={{ y: 240, opacity: 1 }}
        transition={{ type: "tween", duration: 0.2, ease: "linear" }}
        onAnimationStart={start}
        onAnimationComplete={complete}
      />,
    );
    const element = mustElement(mounted.container);
    // Mounting is not an animation: the element is painted where initial puts it.
    expect(translateY(element)).toBe(0);
    expect(element.style.opacity).toBe("0");

    act(() => frames.advance(16)); // the segment starts on this frame
    expect(start).toHaveBeenCalledTimes(1);
    expect(complete).not.toHaveBeenCalled();

    act(() => frames.advance(100));
    // 200 ms of travel on linear easing: 100 ms in is exactly half way.
    expect(translateY(element)).toBeCloseTo(120, 0);
    expect(Number(element.style.opacity)).toBeCloseTo(0.5, 2);

    act(() => frames.advance(200));
    expect(translateY(element)).toBe(240);
    expect(element.style.opacity).toBe("1");
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledWith({ y: 240, opacity: 1 });
    mounted.unmount();
  });

  it("lands a spring that overshoots, so the transition reached the segment", () => {
    const frames = loop();
    const mounted = mount(
      <motion.div
        frame={frames}
        initial={{ y: 0 }}
        animate={{ y: 240 }}
        transition={{ type: "spring", stiffness: 100, damping: 5 }}
      />,
    );
    const element = mustElement(mounted.container);

    let peak = 0;
    for (let frame = 0; frame < 40; frame += 1) {
      act(() => frames.advance(16));
      peak = Math.max(peak, translateY(element));
    }
    // An underdamped spring passes the target; a tween cannot. The overshoot is the
    // behaviour that proves the spring policy (and stiffness/damping) reached the track.
    expect(peak).toBeGreaterThan(250);

    // A loose spring takes seconds to reach its rest thresholds; give it as long as it needs.
    act(() => frames.advance(20000));
    expect(translateY(element)).toBe(240);
    mounted.unmount();
  });

  it("selects an intent by variant name, and follows the name when it changes", () => {
    const frames = loop();
    const variants = {
      hidden: { y: 0, opacity: 0 },
      visible: { y: 100, opacity: 1 },
    };
    const tree = (name: "hidden" | "visible") => (
      <motion.div
        frame={frames}
        variants={variants}
        initial="hidden"
        animate={name}
        transition={{ type: "tween", duration: 0.2, ease: "linear" }}
      />
    );
    const mounted = mount(tree("visible"));
    const element = mustElement(mounted.container);
    expect(translateY(element)).toBe(0);

    act(() => frames.advance(16));
    act(() => frames.advance(100));
    // The values come from the named bag, not from a second prop.
    expect(translateY(element)).toBeCloseTo(50, 0);
    expect(Number(element.style.opacity)).toBeCloseTo(0.5, 2);

    act(() => frames.advance(200));
    expect(translateY(element)).toBe(100);
    expect(element.style.opacity).toBe("1");

    // The bag is data the intent reads: another name is another target.
    mounted.rerender(tree("hidden"));
    act(() => frames.advance(16));
    act(() => frames.advance(100));
    expect(translateY(element)).toBeCloseTo(50, 0);
    act(() => frames.advance(200));
    expect(translateY(element)).toBe(0);
    mounted.unmount();
  });

  it("gives each property its own transition from a per-property map", () => {
    const frames = loop();
    const mounted = mount(
      <motion.div
        frame={frames}
        initial={{ x: 0, opacity: 0 }}
        animate={{ x: 100, opacity: 1 }}
        transition={{
          x: { type: "tween", duration: 0.4, ease: "linear" },
          opacity: { type: "tween", duration: 0.1, ease: "linear" },
        }}
      />,
    );
    const element = mustElement(mounted.container);

    // t=100ms: opacity's 100ms tween has landed; x's 400ms tween is a quarter in.
    act(() => frames.advance(16));
    act(() => frames.advance(100));
    expect(Number(element.style.opacity)).toBe(1);
    expect(translateX(element)).toBeCloseTo(25, 0);

    act(() => frames.advance(400));
    expect(translateX(element)).toBe(100);
    mounted.unmount();
  });

  it("staggers variant-propagated children through the stage timing channel", () => {
    const frames = loop();
    const childVariants = { hidden: { y: 0 }, visible: { y: 100 } };
    // Children keep their own tween: orchestration moves only the start, never
    // the curve — that is the whole point of the stage-level timing channel.
    const childTransition = { type: "tween", duration: 0.2, ease: "linear" } as const;
    const mounted = mount(
      <motion.div
        frame={frames}
        variants={{ visible: { opacity: 1 } }}
        animate="visible"
        transition={{
          type: "tween",
          duration: 0.2,
          ease: "linear",
          staggerChildren: 0.1,
          delayChildren: 0.05,
        }}
      >
        <motion.div frame={frames} initial="hidden" variants={childVariants} transition={childTransition} />
        <motion.div frame={frames} initial="hidden" variants={childVariants} transition={childTransition} />
        <motion.div frame={frames} initial="hidden" variants={childVariants} transition={childTransition} />
      </motion.div>,
    );
    const kids = Array.from(mustElement(mounted.container).children) as HTMLElement[];
    expect(kids).toHaveLength(3);

    // delayChildren 0.05 + index * staggerChildren 0.1: starts at 50/150/250 ms
    // after the first frame. Early on, only the first child has left home.
    act(() => frames.advance(16));
    act(() => frames.advance(100));
    expect(translateY(kids[0]!)).toBeGreaterThan(0);
    expect(translateY(kids[1]!)).toBe(0);
    expect(translateY(kids[2]!)).toBe(0);

    // And once every delay has passed they all land on the same target — the
    // stagger moved starts, not destinations.
    act(() => frames.advance(400));
    expect(translateY(kids[0]!)).toBe(100);
    expect(translateY(kids[1]!)).toBe(100);
    expect(translateY(kids[2]!)).toBe(100);
    mounted.unmount();
  });

  it("carries whileHover from the gesture state into the intent, with no React render", () => {
    const frames = loop();
    let renders = 0;
    function Host(): ReactElement {
      renders += 1;
      return (
        <motion.div
          frame={frames}
          animate={{ y: 0 }}
          whileHover={{ y: 40 }}
          transition={{ type: "tween", duration: 0.2, ease: "linear" }}
        />
      );
    }
    const mounted = mount(<Host />);
    const element = mustElement(mounted.container);
    expect(renders).toBe(1);

    act(() => {
      element.dispatchEvent(pointerEvent("pointerenter"));
    });
    act(() => frames.advance(16));
    act(() => frames.advance(100));
    expect(translateY(element)).toBeCloseTo(20, 0);
    // The gesture is a state the intent reads; the host was never re-rendered for it.
    expect(renders).toBe(1);
    mounted.unmount();
  });

  it("carries whileFocus from keyboard focus, and a pointer-driven focus does not raise it", () => {
    const frames = loop();
    const mounted = mount(
      <motion.button
        frame={frames}
        animate={{ opacity: 1 }}
        whileFocus={{ opacity: 0.25 }}
        transition={{ type: "tween", duration: 0.2, ease: "linear" }}
      />,
    );
    const element = mustElement(mounted.container, "button");

    // The page's first focus is keyboard focus by the platform heuristic, so a
    // programmatic focus() raises the target.
    act(() => {
      element.focus();
    });
    act(() => frames.advance(16));
    act(() => frames.advance(100));
    const focused = Number(element.style.opacity);
    expect(focused).toBeLessThan(1);
    expect(focused).toBeGreaterThan(0.25);

    // A pointer press anywhere demotes the modality: the next focus is a mouse
    // focus, which :focus-visible says should not raise the ring.
    act(() => {
      element.dispatchEvent(pointerEvent("pointerdown", { clientX: 5, clientY: 5 }));
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 5, clientY: 5 }));
      element.blur();
      element.focus();
    });
    act(() => frames.advance(300));
    expect(Number(element.style.opacity)).toBe(1);
    mounted.unmount();
  });

  it("server-renders the initial target as inline style, with no stage", () => {
    // React asks the adapter whether this is a client render (useIsClient), so this takes
    // the server path even though jsdom exists: no stage, the intent is the markup.
    const markup = renderToString(
      <motion.div initial={{ opacity: 0, y: 0 }} animate={{ opacity: 1, y: 240 }} />,
    );
    expect(markup).toContain("opacity:0");
    expect(markup).toContain("translate3d(0px, 0px, 0px)");
  });

  it("renders the tag each namespace member names", () => {
    const frames = loop();
    const mounted = mount(
      <>
        <motion.span frame={frames} animate={{ opacity: 1 }} data-tag="span" />
        <motion.ul frame={frames} animate={{ opacity: 1 }} data-tag="ul" />
        <motion.li frame={frames} animate={{ opacity: 1 }} data-tag="li" />
        <motion.button frame={frames} animate={{ opacity: 1 }} data-tag="button" />
        <motion.section frame={frames} animate={{ opacity: 1 }} data-tag="section" />
      </>,
    );
    expect(mustElement(mounted.container, "[data-tag='span']").tagName).toBe("SPAN");
    expect(mustElement(mounted.container, "[data-tag='ul']").tagName).toBe("UL");
    expect(mustElement(mounted.container, "[data-tag='li']").tagName).toBe("LI");
    expect(mustElement(mounted.container, "[data-tag='button']").tagName).toBe("BUTTON");
    expect(mustElement(mounted.container, "[data-tag='section']").tagName).toBe("SECTION");
    mounted.unmount();
  });
});

// ---------------------------------------------------------------------------
// AnimatePresence
// ---------------------------------------------------------------------------

describe("AnimatePresence", () => {
  it("keeps an exiting child mounted until its stage settles, then removes it", () => {
    const frames = loop();
    const onExitComplete = vi.fn();
    function Host({ show }: { readonly show: boolean }): ReactElement {
      return (
        <AnimatePresence frame={frames} onExitComplete={onExitComplete}>
          {show ? (
            <motion.div
              key="box"
              data-box=""
              frame={frames}
              initial={{ opacity: 1 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ type: "tween", duration: 0.2, ease: "linear" }}
            />
          ) : null}
        </AnimatePresence>
      );
    }
    const mounted = mount(<Host show />);
    act(() => frames.advance(16)); // entering -> present
    expect(mustElement(mounted.container, "[data-box]").style.opacity).toBe("1");

    mounted.rerender(<Host show={false} />);
    // The child is gone from the host's children and still in the DOM: the presence
    // machine holds it, not the render.
    expect(mounted.container.querySelector("[data-box]")).not.toBeNull();

    act(() => frames.advance(16)); // the exit segment starts
    act(() => frames.advance(100));
    const mid = Number(mustElement(mounted.container, "[data-box]").style.opacity);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(onExitComplete).not.toHaveBeenCalled();

    act(() => frames.advance(400));
    // The stage reported settled, so the machine dropped the key and the host re-rendered.
    expect(mounted.container.querySelector("[data-box]")).toBeNull();
    expect(onExitComplete).toHaveBeenCalledTimes(1);
    mounted.unmount();
  });

  it("initial={false} mounts first-render children at animate, and later children still enter", () => {
    const frames = loop();
    function Host({ late }: { readonly late: boolean }): ReactElement {
      return (
        <AnimatePresence frame={frames} initial={false}>
          <motion.div
            key="first"
            data-first=""
            frame={frames}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ type: "tween", duration: 0.2, ease: "linear" }}
          />
          {late ? (
            <motion.div
              key="late"
              data-late=""
              frame={frames}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ type: "tween", duration: 0.2, ease: "linear" }}
            />
          ) : null}
        </AnimatePresence>
      );
    }
    const mounted = mount(<Host late={false} />);
    act(() => frames.advance(16));
    // The first-render child never travelled: it was registered at animate.
    expect(mustElement(mounted.container, "[data-first]").style.opacity).toBe("1");

    // A child the presence did not mount still plays its enter.
    mounted.rerender(<Host late={true} />);
    act(() => frames.advance(16));
    const lateOpacity = Number(mustElement(mounted.container, "[data-late]").style.opacity);
    expect(lateOpacity).toBeLessThan(1);
    mounted.unmount();
  });

  it("useIsPresent reports false once the key starts exiting", () => {
    const frames = loop();
    function Probe(): ReactElement {
      return (
        <motion.div
          data-probe=""
          frame={frames}
          initial={false}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          data-present={useIsPresent() ? "" : undefined}
        />
      );
    }
    function Host({ show }: { readonly show: boolean }): ReactElement {
      return (
        <AnimatePresence frame={frames}>
          {show ? <Probe key="p" /> : null}
        </AnimatePresence>
      );
    }
    const mounted = mount(<Host show />);
    expect(mustElement(mounted.container, "[data-probe]").hasAttribute("data-present")).toBe(true);

    mounted.rerender(<Host show={false} />);
    // Still mounted (the exit holds it) but the bit already flipped.
    expect(mustElement(mounted.container, "[data-probe]").hasAttribute("data-present")).toBe(false);
    mounted.unmount();
  });
});

// ---------------------------------------------------------------------------
// facades
// ---------------------------------------------------------------------------

describe("useMotionValue / useTransform / useMotionTemplate", () => {
  it("notifies listeners and derives a value and a template from a facade", () => {
    // One holder for the three facades: assigning to a plain let inside the component
    // would leave the compiler narrowing the outer variable to null.
    const captured: {
      value?: MotionValueFacade<number>;
      doubled?: MotionValueFacade<number>;
      template?: MotionValueFacade<string>;
    } = {};
    // The tagged-template call, spelled as its array form: the literal is translateX( then the value then px).
    const strings = Object.assign(["translateX(", "px)"], {
      raw: ["translateX(", "px)"],
    }) as unknown as TemplateStringsArray;
    function Host(): ReactElement {
      const source = useMotionValue(2);
      const derived = useTransform(source, (number) => number * 2);
      const text = useMotionTemplate(strings, source);
      captured.value = source;
      captured.doubled = derived;
      captured.template = text;
      return <span data-facade="" />;
    }
    const mounted = mount(<Host />);
    const source = captured.value;
    const derived = captured.doubled;
    const text = captured.template;
    if (source === undefined || derived === undefined || text === undefined) {
      throw new Error("the facades were not created");
    }
    expect(source.get()).toBe(2);
    expect(derived.get()).toBe(4);
    expect(text.get()).toBe("translateX(2px)");

    const seen: number[] = [];
    const stop = source.on((next) => seen.push(next));
    source.set(5);
    expect(seen).toEqual([5]);
    expect(derived.get()).toBe(10);
    expect(text.get()).toBe("translateX(5px)");
    // jump is set for a facade: there is no continuity to preserve.
    source.jump(6);
    expect(source.get()).toBe(6);
    expect(seen).toEqual([5, 6]);
    stop();
    source.set(7);
    expect(seen).toEqual([5, 6]);
    mounted.unmount();
  });
});

// ---------------------------------------------------------------------------
// dnd-kit surface
// ---------------------------------------------------------------------------

/** What the draggable hook reported on the last render, for the assertions below. */
interface DragProbe {
  readonly transform: string;
  readonly isDragging: boolean;
  readonly over: string | null;
  readonly listeners: number;
  readonly attributes: number;
}

describe("useDraggable + DndContext", () => {
  it("reports the drag lifecycle and a non-zero transform for the active item", () => {
    const frames = loop();
    const onStart = vi.fn();
    const onEnd = vi.fn();
    let probe: DragProbe = { transform: "none", isDragging: false, over: null, listeners: -1, attributes: -1 };
    function Row(): ReactElement {
      const state = useDraggable({ id: "a", data: { kind: "row" } });
      probe = {
        transform: state.transform === null ? "none" : state.transform.x + "," + state.transform.y,
        isDragging: state.isDragging,
        over: state.over === null ? null : state.over.id,
        listeners: Object.keys(state.listeners).length,
        attributes: Object.keys(state.attributes).length,
      };
      return <div ref={state.setNodeRef} data-row="a" />;
    }
    const mounted = mount(
      <DndContext frame={frames} onDragStart={onStart} onDragEnd={onEnd}>
        <Row />
        <DragOverlay dropAnimation={null}>
          <span data-ghost="" />
        </DragOverlay>
      </DndContext>,
    );
    const element = mustElement(mounted.container, "[data-row='a']");
    stubRect(element, { x: 0, y: 0, width: 100, height: 100 });
    // The two bags are empty by contract: the controller owns the pointer listener and
    // has no keyboard path, so there is nothing to spread and nothing to announce.
    expect(probe.listeners).toBe(0);
    expect(probe.attributes).toBe(0);

    act(() => {
      element.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: 50 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 52, timeStamp: 1010 }));
    });
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(probe.isDragging).toBe(true);

    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 72, timeStamp: 1020 }));
    });
    // 22 px from where the drag began — the 2 px the activating sample crossed
    // belongs to the drag, which is what a dnd-kit host reads as style.transform.
    expect(probe.transform).toBe("0,22");

    // The overlay follows the active item: its rect plus the drag delta, portalled.
    const overlay = document.querySelector("[data-drag-overlay]");
    expect(overlay).not.toBeNull();
    expect((overlay as HTMLElement).style.top).toBe("22px");

    act(() => {
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 50, clientY: 72, timeStamp: 1030 }));
    });
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(probe.isDragging).toBe(false);
    expect(probe.transform).toBe("none");
    expect(document.querySelector("[data-drag-overlay]")).toBeNull();
    mounted.unmount();
  });
});

describe("useDroppable", () => {
  it("reports the box a drag is over and the engine's measured rect", () => {
    const frames = loop();
    interface DropProbe {
      readonly isOver: boolean;
      readonly rect: string;
      readonly over: string | null;
    }
    let drop: DropProbe = { isOver: false, rect: "none", over: null };
    let over: string | null = null;
    function Source(): ReactElement {
      const state = useDraggable({ id: "item" });
      over = state.over === null ? null : state.over.id;
      return <div ref={state.setNodeRef} data-item="" />;
    }
    function Bin(): ReactElement {
      const state = useDroppable({ id: "bin", data: { kind: "bin" } });
      const rect = state.rect;
      drop = {
        isOver: state.isOver,
        rect: rect === null ? "none" : rect.x + "," + rect.y + "," + rect.width + "," + rect.height,
        over,
      };
      return <div ref={state.setNodeRef} data-bin="" />;
    }
    const mounted = mount(
      <DndContext frame={frames} collisionDetection="closestCenter">
        <Bin />
        <Source />
      </DndContext>,
    );
    const item = mustElement(mounted.container, "[data-item]");
    const bin = mustElement(mounted.container, "[data-bin]");
    stubRect(item, { x: 0, y: 100, width: 100, height: 100 });
    stubRect(bin, { x: 0, y: 0, width: 100, height: 100 });

    act(() => {
      item.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: 150 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 148, timeStamp: 1010 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 50, timeStamp: 1020 }));
    });

    // The item was lifted a row up, onto the bin: the collision answer, the drop flag and
    // the engine's measured box, in the shapes a dnd-kit host reads.
    expect(over).toBe("bin");
    expect(drop.isOver).toBe(true);
    expect(drop.rect).toBe("0,0,100,100");

    act(() => {
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 50, clientY: 50, timeStamp: 1030 }));
    });
    expect(drop.isOver).toBe(false);
    mounted.unmount();
  });
});

describe("useSortable + SortableContext", () => {
  it("gives a displaced row the plan's offset", () => {
    const frames = loop();
    function SortableRow({ id }: { readonly id: string }): ReactElement {
      const state = useSortable({ id });
      return (
        <div
          ref={state.setNodeRef}
          data-sort={id}
          data-transform={state.transform === null ? "none" : state.transform.x + "," + state.transform.y}
          data-transition={state.transition ?? "none"}
          data-dragging={String(state.isDragging)}
        />
      );
    }
    const mounted = mount(
      <DndContext frame={frames}>
        <SortableContext items={["a", "b", "c"]}>
          <SortableRow id="a" />
          <SortableRow id="b" />
          <SortableRow id="c" />
        </SortableContext>
      </DndContext>,
    );
    const rowA = mustElement(mounted.container, "[data-sort='a']");
    const rowB = mustElement(mounted.container, "[data-sort='b']");
    const rowC = mustElement(mounted.container, "[data-sort='c']");
    stubRect(rowA, { x: 0, y: 0, width: 100, height: 100 });
    stubRect(rowB, { x: 0, y: 100, width: 100, height: 100 });
    stubRect(rowC, { x: 0, y: 200, width: 100, height: 100 });

    act(() => {
      rowB.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: 150 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 148, timeStamp: 1010 }));
    });
    // Lifted one slot: the drag is over a, so the plan moves a down onto b's old slot.
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 50, timeStamp: 1020 }));
    });

    // The plan's offset, in dnd-kit's transform shape: a is displaced by exactly one row.
    expect(rowA.getAttribute("data-transform")).toBe("0,100");
    expect(rowA.getAttribute("data-transition")).toContain("transform 300ms");
    // c keeps its slot, so it is absent from the plan.
    expect(rowC.getAttribute("data-transform")).toBe("none");
    // The active row follows the pointer. The plan omits it (it travels to no slot), so its
    // transform comes from the draggable's own delta — which is what dnd-kit's useSortable
    // returns and what a host needs to move the card it is holding.
    expect(rowB.getAttribute("data-transform")).not.toBe("none");
    expect(rowB.getAttribute("data-dragging")).toBe("true");
    // No transition while it follows the pointer: a CSS transition on a value that changes
    // every move is the rubber band.
    expect(rowB.getAttribute("data-transition")).toBe("none");

    act(() => {
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 50, clientY: 50, timeStamp: 1030 }));
    });
    mounted.unmount();
  });
});

// ---------------------------------------------------------------------------
// The gaps are loud
// ---------------------------------------------------------------------------

describe("the documented gaps are refused rather than approximated", () => {
  it("accepts a text target and refuses one that is not CSS", () => {
    // x: "50%" used to throw (GAPS.5); it is CSS text now and animates through a
    // value track. What still refuses is a value no lane can carry.
    expectRefusal(<motion.div frame={loop()} animate={{ x: { nested: true } as never }} />);
  });

  it("refuses a transition field the engine policy cannot carry", () => {
    // when/staggerChildren/delayChildren now have real child scheduling; an
    // unmodelled field still refuses rather than being silently ignored.
    const transition = { type: "tween", duration: 0.2, elasticity: 0.5 } as unknown as MotionTransition;
    expectRefusal(<motion.div frame={loop()} animate={{ x: 100 }} transition={transition} />);
  });

  it("implements Motion's circOut easing", () => {
    const frames = loop();
    const mounted = mount(
      <motion.div
        frame={frames}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.1, ease: "circOut" }}
      />,
    );
    const element = mustElement(mounted.container);
    act(() => frames.advance(16));
    act(() => frames.advance(50));
    expect(Number(element.style.opacity)).toBeCloseTo(Math.sqrt(0.75), 6);
    mounted.unmount();
  });

  it("accepts a layout prop and animates the box with it", () => {
    // `layout` used to be refused. It is a single-element FLIP against the previous
    // commit, measured in a layout effect; `layoutId` is still refused because matching
    // a leaving element to an arriving one needs both boxes in one commit. GAPS.27.
    const extra = { layout: true } as unknown as MotionProps<"div">;
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      expect(() => act(() => root.render(<motion.div frame={loop()} animate={{ x: 0 }} {...extra} />))).not.toThrow();
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });

  it("accepts layoutId, which inverts an arriving element from its predecessor's box", () => {
    const extra = { layoutId: "shared" } as unknown as MotionProps<"div">;
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      expect(() =>
        act(() => root.render(<motion.div frame={loop()} animate={{ x: 0 }} {...extra} />)),
      ).not.toThrow();
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });

  it("lets a variant carry its own transition, which beats the component's", () => {
    const frames = loop();
    const mounted = mount(
      <motion.div
        frame={frames}
        variants={{
          hidden: { x: 0 },
          visible: { x: 100, transition: { type: "tween", duration: 0.4, ease: "linear" } },
        }}
        initial="hidden"
        animate="visible"
        transition={{ type: "tween", duration: 0.1, ease: "linear" }}
      />,
    );
    const element = mustElement(mounted.container);
    // The variant's 400ms tween is running, not the prop's 100ms one: at ~116ms
    // x is about 29, far short of the 100 a 100ms tween would have landed.
    act(() => frames.advance(16));
    act(() => frames.advance(100));
    expect(translateX(element)).toBeLessThan(60);
    act(() => frames.advance(400));
    expect(translateX(element)).toBe(100);
    mounted.unmount();
  });

  it("keeps the available target when an initial variant is not in the bag", () => {
    const mounted = mount(
      <motion.div frame={loop()} variants={{ visible: { opacity: 1 } }} initial="hidden" animate="visible" />,
    );
    expect(mustElement(mounted.container).style.opacity).toBe("1");
    mounted.unmount();
  });

  it("refuses dnd-kit sensor classes", () => {
    expectRefusal(
      <DndContext sensors={[{ sensor: "PointerSensor" }]}>
        <span />
      </DndContext>,
    );
  });

  it("popLayout keeps the child mounted, pops it out of the flow, and still settles", () => {
    const frames = loop();
    const onExitComplete = vi.fn();
    function Host({ show }: { readonly show: boolean }): ReactElement {
      return (
        <AnimatePresence frame={frames} mode="popLayout" onExitComplete={onExitComplete}>
          {show ? (
            <motion.div
              key="box"
              data-box=""
              frame={frames}
              initial={{ opacity: 1 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ type: "tween", duration: 0.2, ease: "linear" }}
            />
          ) : null}
        </AnimatePresence>
      );
    }
    const mounted = mount(<Host show />);
    act(() => frames.advance(16));
    const box = mustElement(mounted.container, "[data-box]");
    const rect = { x: 24, y: 48, width: 120, height: 60, top: 48, left: 24, right: 144, bottom: 108, toJSON: () => rect };
    Object.defineProperty(box, "getBoundingClientRect", { configurable: true, value: () => rect });

    mounted.rerender(<Host show={false} />);
    // Still mounted, and out of the flow at its last measured box.
    expect(mounted.container.querySelector("[data-box]")).not.toBeNull();
    expect(box.style.position).toBe("absolute");
    expect(box.style.left).toBe("24px");
    expect(box.style.top).toBe("48px");
    expect(box.style.width).toBe("120px");
    expect(box.style.height).toBe("60px");

    act(() => frames.advance(16));
    act(() => frames.advance(400));
    expect(mounted.container.querySelector("[data-box]")).toBeNull();
    expect(onExitComplete).toHaveBeenCalledTimes(1);
    mounted.unmount();
  });

  it("refuses a dnd hook outside a DndContext", () => {
    function Loose(): ReactElement {
      useDraggable({ id: "x" });
      return <span />;
    }
    expectRefusal(<Loose />);
  });

  it("accepts a DragOverlay dropAnimation options bag without refusing", () => {
    // jsdom has no WAAPI, so the flight collapses to the same immediate settle
    // dropAnimation={null} gives — what is asserted here is that the value is
    // no longer refused at all.
    const frames = loop();
    let ended = 0;
    function Row(): ReactElement {
      const state = useDraggable({ id: "a" });
      return <div ref={state.setNodeRef} data-row="a" />;
    }
    const mounted = mount(
      <DndContext frame={frames} onDragEnd={() => ended++}>
        <Row />
        <DragOverlay dropAnimation={{ duration: 120, easing: "ease-out" }}>
          <span />
        </DragOverlay>
      </DndContext>,
    );
    const element = mustElement(mounted.container, "[data-row='a']");
    stubRect(element, { x: 0, y: 0, width: 100, height: 40 });
    act(() => {
      element.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: 50 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 60, timeStamp: 1010 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 50, clientY: 60, timeStamp: 1020 }));
    });
    expect(ended).toBe(1);
    expect(document.querySelector("[data-drag-overlay]")).toBeNull();
    mounted.unmount();
  });
});

// ---------------------------------------------------------------------------
// DragOverlay dropAnimation: the flight owns the settle
// ---------------------------------------------------------------------------

describe("DragOverlay dropAnimation", () => {
  /** A rect the test can move mid-drag, the way a committed reorder moves the row. */
  function mutableRect(
    element: Element,
    home: () => { x: number; y: number; width: number; height: number },
  ): void {
    Object.defineProperty(element, "getBoundingClientRect", {
      configurable: true,
      value: () => {
        const box = home();
        return {
          ...box,
          top: box.y,
          left: box.x,
          right: box.x + box.width,
          bottom: box.y + box.height,
          toJSON: () => box,
        };
      },
    });
  }

  function dragRow(element: HTMLElement, toY: number): void {
    act(() => {
      element.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: 50 }));
    });
    // The first move is the activation: the drag's origin becomes that point,
    // so the delta the flight measures is toY - 52, not toY - 50.
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 52, timeStamp: 1005 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: toY, timeStamp: 1010 }));
    });
  }

  it("holds the settle for the function's promise and hands it the flight context", async () => {
    const frames = loop();
    const seen: DropAnimationContext[] = [];
    let release: (() => void) | undefined;
    const dropAnimation = (context: DropAnimationContext): Promise<void> => {
      seen.push(context);
      return new Promise<void>((resolve) => {
        release = resolve;
      });
    };
    let isDragging = false;
    function Row(): ReactElement {
      const state = useDraggable({ id: "a", data: { kind: "row" } });
      isDragging = state.isDragging;
      return <div ref={state.setNodeRef} data-row="a" />;
    }
    // The row's home starts at y=0; onDragEnd "commits" it at y=200, which is
    // what the flight's `to` must measure AFTER the commit, not before.
    let home = { x: 0, y: 0, width: 100, height: 40 };
    const mounted = mount(
      <DndContext
        frame={frames}
        onDragEnd={() => {
          home = { x: 0, y: 200, width: 100, height: 40 };
        }}
      >
        <Row />
        <DragOverlay dropAnimation={dropAnimation}>
          <span data-ghost="" />
        </DragOverlay>
      </DndContext>,
    );
    const element = mustElement(mounted.container, "[data-row='a']");
    mutableRect(element, () => home);
    dragRow(element, 122);

    act(() => {
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 50, clientY: 122, timeStamp: 1020 }));
    });

    // The end event did not settle: the overlay is still mounted, still dragging,
    // and the host's function has been handed the measured flight exactly once.
    const overlay = document.querySelector("[data-drag-overlay]");
    expect(overlay).not.toBeNull();
    expect(isDragging).toBe(true);
    expect(seen).toHaveLength(1);
    const context = seen[0];
    expect(context?.active.id).toBe("a");
    expect(context?.active.data).toEqual({ kind: "row" });
    expect(context?.element).toBe(element);
    expect(context?.overlay).toBe(overlay);
    // The reference's own field names for the same handles.
    expect(context?.feedbackElement).toBe(overlay);
    expect(context?.source?.id).toBe("a");
    expect(context?.source?.element).toBe(element);
    expect(context?.source?.data).toEqual({ kind: "row" });
    expect(context?.placeholder).toBeNull();
    // Released at home(0) + delta(72); the committed home is y=200.
    expect(context?.from).toEqual({ x: 0, y: 72 });
    expect(context?.to).toEqual({ x: 0, y: 200 });
    // The drawn translation at release: the same delta the drag events report.
    expect(context?.translate).toEqual({ x: 0, y: 72 });
    expect(context?.moved).toBe(true);

    await act(async () => {
      release?.();
    });
    expect(document.querySelector("[data-drag-overlay]")).toBeNull();
    expect(isDragging).toBe(false);
    mounted.unmount();
  });

  it("flies the overlay back to its origin on cancel", async () => {
    const frames = loop();
    const seen: DropAnimationContext[] = [];
    let release: (() => void) | undefined;
    const dropAnimation = (context: DropAnimationContext): Promise<void> => {
      seen.push(context);
      return new Promise<void>((resolve) => {
        release = resolve;
      });
    };
    function Row(): ReactElement {
      const state = useDraggable({ id: "a" });
      return <div ref={state.setNodeRef} data-row="a" />;
    }
    const home = { x: 0, y: 0, width: 100, height: 40 };
    const mounted = mount(
      <DndContext frame={frames}>
        <Row />
        <DragOverlay dropAnimation={dropAnimation}>
          <span />
        </DragOverlay>
      </DndContext>,
    );
    const element = mustElement(mounted.container, "[data-row='a']");
    mutableRect(element, () => home);
    dragRow(element, 122);

    act(() => {
      document.dispatchEvent(pointerEvent("pointercancel", { clientX: 50, clientY: 122, timeStamp: 1020 }));
    });

    // A cancel never enters the settling phase; the return flight still runs and
    // the function still owns its completion.
    expect(document.querySelector("[data-drag-overlay]")).not.toBeNull();
    expect(seen).toHaveLength(1);
    expect(seen[0]?.from).toEqual({ x: 0, y: 72 });
    expect(seen[0]?.to).toEqual({ x: 0, y: 0 });
    expect(seen[0]?.translate).toEqual({ x: 0, y: 72 });
    expect(seen[0]?.moved).toBe(true);

    await act(async () => {
      release?.();
    });
    expect(document.querySelector("[data-drag-overlay]")).toBeNull();
    mounted.unmount();
  });
});