/** @vitest-environment jsdom */
//
// The React surface, proven where the engine's own tests cannot reach: on a real
// (jsdom) element, driven by a manual loop, so "a frame happened" is a fact rather
// than a timeout. Every test names the behaviour a host would notice if it broke.

import { StrictMode, act } from "react";
import type { CSSProperties, ReactElement } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop, getDocumentRuntime } from "@bevelo/runtime";
import { createTrack } from "@bevelo/motion";
import type { Policy } from "@bevelo/motion";
import { Stage } from "../src/stage";
import type { StageHandle } from "../src/stage";
import { useReducedMotion, useStage, useTrack } from "../src/stage-hooks";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

/**
 * Every console.error React emits while the callback runs. A hydration mismatch is
 * reported there, and a mismatch is what the server path must not produce.
 */
async function consoleErrors(run: () => Promise<void> | void): Promise<string[]> {
  const messages: string[] = [];
  const spy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    messages.push(args.map((arg) => String(arg)).join(" "));
  });
  try {
    await run();
  } finally {
    spy.mockRestore();
  }
  return messages;
}

/**
 * A tween with an exact duration and linear easing, so an expected value is
 * arithmetic rather than a property of a spring's curve. 240px over 200ms is 1.2px
 * per millisecond, which is the number every assertion below relies on.
 */
const TWEEN_200: Policy = { type: "tween", durationMs: 200, ease: "linear" };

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

/** The single element the Stage rendered. */
function stageElement(container: HTMLElement): HTMLElement {
  const element = container.firstElementChild;
  if (!(element instanceof HTMLElement)) {
    throw new Error("expected the Stage to render one element");
  }
  return element;
}

/**
 * The translate an element's transform applies on y, in px: the proof that a frame
 * wrote something, and how far.
 */
function translateY(element: HTMLElement): number {
  const match = /translate3d\(([-\d.]+)px, ([-\d.]+)px,/u.exec(element.style.transform);
  const value = match?.[2];
  if (value === undefined) {
    throw new Error("no y translate in " + JSON.stringify(element.style.transform));
  }
  return Number(value);
}

describe("<Stage>", () => {
  it("renders the tag 'as' names, and passes className, attributes and handlers through", () => {
    const loop = createManualFrameLoop();
    const onClick = vi.fn();
    const extras = { "data-flag": "on" } as const;
    const mounted = mount(
      <Stage
        as="section"
        intent={{ y: 0 }}
        frame={loop}
        className="panel"
        title="details"
        onClick={onClick}
        {...extras}
      />,
    );
    const element = stageElement(mounted.container);
    expect(element.tagName).toBe("SECTION");
    expect(element.className).toBe("panel");
    expect(element.getAttribute("title")).toBe("details");
    // A data-* attribute is not in the component's prop type, so it arrives the way
    // a host's own spread does.
    expect(element.getAttribute("data-flag")).toBe("on");
    element.click();
    expect(onClick).toHaveBeenCalledTimes(1);
    mounted.unmount();
  });

  it("renders a div by default and hands the host's ref the same element", () => {
    const loop = createManualFrameLoop();
    let hostRef: HTMLDivElement | null = null;
    const mounted = mount(
      <Stage
        intent={{ y: 0 }}
        frame={loop}
        ref={(node: HTMLDivElement | null) => {
          hostRef = node;
        }}
      />,
    );
    const element = stageElement(mounted.container);
    expect(element.tagName).toBe("DIV");
    expect(hostRef).toBe(element);
    mounted.unmount();
  });

  it("re-segments from the current value instead of jumping to the new intent", () => {
    const loop = createManualFrameLoop();
    const mounted = mount(<Stage intent={{ y: 0 }} frame={loop} policy={TWEEN_200} />);
    const element = stageElement(mounted.container);
    // Mounting is not an animation: the track starts where the intent is.
    expect(translateY(element)).toBe(0);

    mounted.rerender(<Stage intent={{ y: 240 }} frame={loop} policy={TWEEN_200} />);
    // The frame that notices the change is the segment's t=0, so the first advance
    // only moves the clock; the next one has elapsed time to show.
    act(() => loop.advance(16));
    act(() => loop.advance(16));
    const first = translateY(element);
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(240);

    act(() => loop.advance(16));
    expect(translateY(element)).toBeGreaterThan(first);
    // 200ms after the segment started, it lands exactly on the intent.
    act(() => loop.advance(400));
    expect(translateY(element)).toBe(240);
    mounted.unmount();
  });

  it("does not re-segment a property whose value did not change", () => {
    const loop = createManualFrameLoop();
    const mounted = mount(<Stage intent={{ y: 0 }} frame={loop} policy={TWEEN_200} />);
    const element = stageElement(mounted.container);
    mounted.rerender(<Stage intent={{ y: 240 }} frame={loop} policy={TWEEN_200} />);
    act(() => loop.advance(48)); // t=48: the segment started at t=16, so y is 38.4

    // A re-render that restates the same y (and adds a property) must not restart
    // the lane: the segment that started at t=16 lands at t=216, while a restart
    // here would land at t=248.
    mounted.rerender(
      <Stage intent={{ y: 240, opacity: 0.4 }} frame={loop} policy={TWEEN_200} className="later" />,
    );
    // The property that appeared was written in the commit, before the next frame.
    expect(element.style.opacity).toBe("0.4");
    act(() => loop.advance(176)); // t=224
    expect(translateY(element)).toBe(240);
    mounted.unmount();
  });

  it("moves the engine to the new element when the tag changes", () => {
    const loop = createManualFrameLoop();
    const mounted = mount(<Stage as="div" intent={{ y: 32 }} frame={loop} policy={TWEEN_200} />);
    expect(stageElement(mounted.container).tagName).toBe("DIV");

    mounted.rerender(<Stage as="section" intent={{ y: 64 }} frame={loop} policy={TWEEN_200} />);
    const section = stageElement(mounted.container);
    expect(section.tagName).toBe("SECTION");
    // A new element is a new stage: it starts at the new intent rather than
    // travelling from the tag it replaced.
    expect(translateY(section)).toBe(64);
    mounted.unmount();
  });

  it("does not re-render the element per frame", () => {
    const loop = createManualFrameLoop();
    let renders = 0;
    function Host({ y }: { readonly y: number }) {
      renders += 1;
      return <Stage intent={{ y }} frame={loop} policy={TWEEN_200} />;
    }
    const mounted = mount(<Host y={0} />);
    expect(renders).toBe(1);
    mounted.rerender(<Host y={240} />);
    expect(renders).toBe(2);

    act(() => loop.advance(160)); // ten frames of animation
    // The frames ran — the element is partway — and React was never told.
    expect(translateY(stageElement(mounted.container))).toBeGreaterThan(0);
    expect(renders).toBe(2);
    mounted.unmount();
  });

  it("lands positional travel in one frame when the host reports reduced motion", () => {
    const loop = createManualFrameLoop();
    const reducedMotion = (): boolean => true;
    const mounted = mount(
      <Stage intent={{ y: 0 }} frame={loop} policy={TWEEN_200} reducedMotion={reducedMotion} />,
    );
    const element = stageElement(mounted.container);
    mounted.rerender(
      <Stage intent={{ y: 240 }} frame={loop} policy={TWEEN_200} reducedMotion={reducedMotion} />,
    );
    // A translate is positional travel, so reduced motion removes it: the value is
    // at its destination on the first sample instead of 200ms later.
    act(() => loop.advance(16));
    expect(translateY(element)).toBe(240);
    mounted.unmount();
  });

  it("keeps the host's own style while the engine writes the properties it owns", () => {
    const loop = createManualFrameLoop();
    const mounted = mount(
      <Stage intent={{ y: 32 }} frame={loop} style={{ color: "red" }} />,
    );
    const element = stageElement(mounted.container);
    expect(element.style.color).toBe("red");
    expect(translateY(element)).toBe(32);
    mounted.unmount();
  });

  it("stops the engine on unmount", async () => {
    const loop = createManualFrameLoop();
    const mounted = mount(<Stage intent={{ y: 0 }} frame={loop} policy={TWEEN_200} />);
    const element = stageElement(mounted.container);
    mounted.rerender(<Stage intent={{ y: 240 }} frame={loop} policy={TWEEN_200} />);
    act(() => loop.advance(48)); // mid-flight: the engine owes a frame until it lands
    const midway = element.style.transform;
    expect(translateY(element)).toBeGreaterThan(0);
    expect(translateY(element)).toBeLessThan(240);

    mounted.unmount();
    // The dispose is deferred one microtask (the adapter's StrictMode rule), so the
    // engine is gone one microtask after the unmount, not one frame after it.
    await Promise.resolve();
    // The last animating frame raised one request and nothing can take a request
    // back; the frame that pays it has no jobs left to run and the loop sleeps.
    act(() => loop.advance(16));
    expect(loop.running).toBe(false);
    const idleFrames = loop.stats.frames;

    act(() => loop.advance(160));
    expect(loop.stats.frames).toBe(idleFrames);
    expect(element.style.transform).toBe(midway);
  });

  it("leaves one live stage after StrictMode's double mount", async () => {
    const loop = createManualFrameLoop();
    const mounted = mount(
      <StrictMode>
        <Stage intent={{ y: 0 }} frame={loop} policy={TWEEN_200} />
      </StrictMode>,
    );
    const element = stageElement(mounted.container);
    expect(mounted.container.querySelectorAll("div").length).toBe(1);

    mounted.rerender(
      <StrictMode>
        <Stage intent={{ y: 240 }} frame={loop} policy={TWEEN_200} />
      </StrictMode>,
    );
    act(() => loop.advance(48));
    const animated = translateY(element);
    // A stage disposed by the simulated unmount would write nothing after the
    // remount, so an intermediate value proves the survivor is live.
    expect(animated).toBeGreaterThan(0);
    expect(animated).toBeLessThan(240);

    // And it is exactly one: a leaked second stage would still be writing to the
    // element after this one's unmount, so the loop would keep asking for frames.
    const midway = element.style.transform;
    mounted.unmount();
    await Promise.resolve();
    act(() => loop.advance(16)); // pays the one request the last frame raised
    expect(loop.running).toBe(false);
    const idleFrames = loop.stats.frames;
    act(() => loop.advance(160));
    expect(loop.stats.frames).toBe(idleFrames);
    expect(element.style.transform).toBe(midway);
  });

  it("server-renders the intent as an inline style, with no stage", () => {
    // React asks the adapter whether this is a client render (useIsClient), so
    // renderToString takes the server snapshot even though jsdom exists. That is the
    // same path check:ssr exercises in a process with no DOM at all.
    const markup = renderToString(
      <Stage as="section" intent={{ y: 240, opacity: 0.5, originX: 0 }} />,
    );
    expect(markup).toContain("<section");
    expect(markup).toContain("translate3d(0px, 240px, 0px)");
    expect(markup).toContain("opacity:0.5");
    // An origin channel is the second transform string present() owns.
    expect(markup).toContain("transform-origin:0px 50%");
  });
});

describe("<Stage> hydration", () => {
  it("hydrates the server's present style and then animates from it", async () => {
    const loop = createManualFrameLoop();
    const tree = (y: number) => <Stage intent={{ y }} frame={loop} policy={TWEEN_200} />;
    const markup = renderToString(tree(0));
    expect(markup).toContain("translate3d(0px, 0px, 0px)");

    const container = document.createElement("div");
    container.innerHTML = markup;
    document.body.append(container);
    const element = stageElement(container);

    let root: ReturnType<typeof hydrateRoot> | undefined;
    const errors = await consoleErrors(async () => {
      await act(async () => {
        root = hydrateRoot(container, tree(0));
      });
    });
    // The first hydration render takes the server snapshot too, so the two agree and
    // React keeps the server's markup instead of replacing it.
    expect(errors).toEqual([]);
    expect(element.style.transform).toBe("translate3d(0px, 0px, 0px)");

    // After hydration the engine owns the element and animates from where the
    // server put it.
    act(() => root?.render(tree(240)));
    act(() => loop.advance(48));
    const midway = translateY(element);
    expect(midway).toBeGreaterThan(0);
    expect(midway).toBeLessThan(240);
    await act(async () => root?.unmount());
  });
});

describe("useStage", () => {
  it("hands a host the live stage after mount, and undefined after unmount", async () => {
    const loop = createManualFrameLoop();
    let handle: StageHandle | undefined;
    function Host() {
      const current = useStage({ y: 0 }, { frame: loop, policy: TWEEN_200 });
      handle = current;
      return <div ref={current.ref} />;
    }
    const mounted = mount(<Host />);
    const element = stageElement(mounted.container);
    // A getter, so reading it from a host's effect works without an extra render:
    // the handle existed before the stage did.
    expect(handle?.stage?.element).toBe(element);

    mounted.unmount();
    await Promise.resolve();
    expect(handle?.stage).toBeUndefined();
  });

  it("presents the intent, not the value a frame has reached", () => {
    const loop = createManualFrameLoop();
    let present: CSSProperties = {};
    function Host({ y }: { readonly y: number }) {
      const handle = useStage({ y }, { frame: loop, policy: TWEEN_200 });
      present = handle.present;
      return <div ref={handle.ref} />;
    }
    const mounted = mount(<Host y={0} />);
    expect(present.transform).toBe("translate3d(0px, 0px, 0px)");

    mounted.rerender(<Host y={240} />);
    act(() => loop.advance(48));
    const animated = translateY(stageElement(mounted.container));
    expect(animated).toBeGreaterThan(0);
    expect(animated).toBeLessThan(240);
    // present is the second output of the same intent: where the element is going.
    expect(present.transform).toBe("translate3d(0px, 240px, 0px)");

    // Its identity survives a render that restates the intent, so a host can put it
    // in a dependency array without re-running it.
    const before = present;
    mounted.rerender(<Host y={240} />);
    expect(present).toBe(before);
    mounted.unmount();
  });
});

describe("useTrack", () => {
  it("re-renders on a changed value and not between changes", () => {
    let intent = 0;
    const track = createTrack({ name: "y", intent: () => intent });
    let renders = 0;
    function Value() {
      renders += 1;
      return <span>{useTrack(track)}</span>;
    }
    const mounted = mount(<Value />);
    expect(renders).toBe(1);
    expect(mounted.container.textContent).toBe("0");

    // Samples that do not move the value notify the subscriber; only a changed value
    // may cost a render.
    act(() => {
      track.sample(0);
      track.sample(16);
    });
    expect(renders).toBe(1);

    intent = 240;
    act(() => {
      track.sample(32);
    });
    // The segment starts at t=32, so this frame is still at the old value.
    expect(renders).toBe(1);

    act(() => {
      track.sample(48);
    });
    expect(renders).toBe(2);
    expect(mounted.container.textContent).not.toBe("0");

    act(() => {
      track.sample(48);
    });
    expect(renders).toBe(2);
    mounted.unmount();
  });
});

describe("useReducedMotion", () => {
  it("reads the environment's one media query and follows its change", () => {
    getDocumentRuntime(document).dispose();
    const listeners = new Set<(event: { matches: boolean }) => void>();
    let reduced = false;
    const query = {
      get matches(): boolean {
        return reduced;
      },
      media: "(prefers-reduced-motion: reduce)",
      addEventListener: (_type: string, listener: (event: { matches: boolean }) => void): void => {
        listeners.add(listener);
      },
      removeEventListener: (
        _type: string,
        listener: (event: { matches: boolean }) => void,
      ): void => {
        listeners.delete(listener);
      },
    };
    const matchMedia = vi.fn(() => query);
    Object.defineProperty(window, "matchMedia", {
      value: matchMedia,
      configurable: true,
      writable: true,
    });

    function Probe() {
      return <span>{useReducedMotion() ? "reduced" : "full"}</span>;
    }
    const mounted = mount(
      <>
        <Probe />
        <Probe />
      </>,
    );
    expect(mounted.container.textContent).toBe("fullfull");
    // One query for the tree, not one per component: the runtime's environment is
    // shared, so two readers cost one listener.
    expect(matchMedia).toHaveBeenCalledTimes(1);

    reduced = true;
    act(() => {
      for (const listener of listeners) listener({ matches: true });
    });
    expect(mounted.container.textContent).toBe("reducedreduced");
    mounted.unmount();
    getDocumentRuntime(document).dispose();
  });
});
