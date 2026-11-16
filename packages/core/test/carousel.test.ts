import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualScheduler } from "@ui-kit/motion";
import { carousel, carouselSlideCount } from "../src/components/carousel";
import type { Schedule, ScheduleHandle } from "../src/components/tooltip";
import type { Child } from "../src/render";
import { flush } from "../src/signal";

type Instance = ReturnType<typeof carousel>;

const instances: Instance[] = [];

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  document.body.innerHTML = "";
});

const slide = (text: string): Child => ({ tag: "div", children: [text] });
const SLIDES: Child[] = [slide("One"), slide("Two"), slide("Three")];

function mount(options: Parameters<typeof carousel>[0] = {}): Instance {
  const instance = carousel({ reducedMotion: true, ...options });
  instances.push(instance);
  document.body.append(instance.element);
  return instance;
}

function region(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[role="region"]');
  if (!element) {
    throw new Error("the carousel rendered no region");
  }
  return element;
}

function track(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[data-part="track"]');
  if (!element) {
    throw new Error("the carousel rendered no track");
  }
  return element;
}

function transforms(): string {
  return track().style.transform;
}

function slides(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-part="slide"]')];
}

function dots(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-part="dot"]')];
}

function button(part: "previous" | "next"): HTMLButtonElement {
  const element = document.querySelector<HTMLButtonElement>('[data-part="' + part + '"]');
  if (!element) {
    throw new Error("the carousel rendered no " + part + " button");
  }
  return element;
}

function autoplayButton(root: Element): HTMLButtonElement | null {
  return root.querySelector<HTMLButtonElement>('[data-part="autoplay"]');
}

function key(name: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  region().dispatchEvent(event);
  return event;
}

function click(element: Element): void {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flush();
}

type GestureStep = readonly [
  type: "down" | "move" | "up" | "cancel",
  x: number,
  y: number,
  time: number,
];

/**
 * A pointer event with a chosen `timeStamp`. jsdom stamps events with the wall
 * clock and the recogniser derives velocity from the difference, so a test that
 * left the default stamp would classify by speed rather than by distance.
 */
function pointer(
  type: "down" | "move" | "up" | "cancel",
  x: number,
  y: number,
  time: number,
): PointerEvent {
  const event = new PointerEvent("pointer" + type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    clientX: x,
    clientY: y,
  });
  Object.defineProperty(event, "timeStamp", { value: time, configurable: true });
  return event;
}

/** Feeds the whole gesture to the region and lets the effects commit. */
function play(steps: readonly GestureStep[]): void {
  for (const [type, x, y, time] of steps) {
    region().dispatchEvent(pointer(type, x, y, time));
  }
  flush();
}

/** 80px over 200ms: distance, not speed, makes this a swipe. */
function horizontalSwipe(fromX: number, toX: number, y = 100): readonly GestureStep[] {
  return [
    ["down", fromX, y, 0],
    ["move", (fromX + toX) / 2, y, 100],
    ["up", toX, y, 200],
  ];
}

function verticalSwipe(fromY: number, toY: number, x = 200): readonly GestureStep[] {
  return [
    ["down", x, fromY, 0],
    ["move", x, (fromY + toY) / 2, 100],
    ["up", x, toY, 200],
  ];
}

/** A drag past the axis lock but under the 24px swipe threshold, moved slowly. */
function shortDrag(fromX: number, toX: number): readonly GestureStep[] {
  return [
    ["down", fromX, 100, 0],
    ["move", (fromX + toX) / 2, 100, 200],
    ["up", toX, 100, 400],
  ];
}

/** jsdom has no layout, so the slide's measured width is supplied by the test. */
function stubExtent(instance: Instance, width: number): void {
  const element = instance.element.querySelector<HTMLElement>('[data-part="viewport"]');
  if (!element) {
    throw new Error("the carousel rendered no viewport");
  }
  Object.defineProperty(element, "clientWidth", { value: width, configurable: true });
}

/** The track's percentage offset, parsed so a test does not compare float strings. */
function trackOffset(): number {
  const match = /translate[XY]\((-?[0-9.]+)%\)/.exec(transforms());
  if (!match || match[1] === undefined) {
    throw new Error("the track has no percentage transform: " + transforms());
  }
  return Number(match[1]);
}

interface Timer {
  run: () => void;
  cancelled: boolean;
  delay: number;
}

function fakeSchedule(): { schedule: Schedule; timers: Timer[] } {
  const timers: Timer[] = [];
  const schedule: Schedule = (run, delayMs) => {
    const timer: Timer = { run, cancelled: false, delay: delayMs };
    timers.push(timer);
    const handle: ScheduleHandle = {
      cancel() {
        timer.cancelled = true;
      },
    };
    return handle;
  };
  return { schedule, timers };
}

describe("carousel geometry", () => {
  it("uses the declared count, else the children it was given", () => {
    expect(carouselSlideCount(0, SLIDES)).toBe(3);
    expect(carouselSlideCount(5, SLIDES)).toBe(5);
    expect(carouselSlideCount(0, [])).toBe(0);
    expect(carouselSlideCount(Number.NaN, SLIDES)).toBe(3);
    expect(carouselSlideCount(2.9, SLIDES)).toBe(2);
  });
});

describe("carousel rendering", () => {
  it("renders a labelled region with roledescription carousel", () => {
    mount({ children: SLIDES, label: "Gallery" });
    flush();
    const element = region();
    expect(element.getAttribute("role")).toBe("region");
    expect(element.getAttribute("aria-roledescription")).toBe("carousel");
    expect(element.getAttribute("aria-label")).toBe("Gallery");
    expect(element.getAttribute("tabindex")).toBe("0");
    expect(element.getAttribute("data-index")).toBe("0");
    expect(element.getAttribute("data-count")).toBe("3");
  });

  it("renders one labelled slide per child and hides the inactive ones", () => {
    mount({ children: SLIDES });
    flush();
    const elements = slides();
    expect(elements).toHaveLength(3);
    expect(elements[0]?.getAttribute("role")).toBe("group");
    expect(elements[0]?.getAttribute("aria-roledescription")).toBe("slide");
    expect(elements[0]?.getAttribute("aria-label")).toBe("1 of 3");
    expect(elements[2]?.getAttribute("aria-label")).toBe("3 of 3");
    expect(elements[0]?.hasAttribute("aria-hidden")).toBe(false);
    expect(elements[1]?.getAttribute("aria-hidden")).toBe("true");
    expect(elements[0]?.textContent).toBe("One");
  });

  it("makes inactive slides inert and leaves the active one interactive", () => {
    mount({ children: SLIDES });
    flush();
    const elements = slides();
    expect(elements[0]?.hasAttribute("inert")).toBe(false);
    expect(elements[1]?.getAttribute("inert")).toBe("");
    expect(elements[2]?.getAttribute("inert")).toBe("");
    // aria-hidden and inert travel together: one keeps the slide out of the
    // accessibility tree, the other keeps Tab out of its controls.
    expect(elements[1]?.getAttribute("aria-hidden")).toBe("true");
  });

  it("keeps focusable content inside an inactive slide out of the tab order", () => {
    const withLink = (label: string): Child => ({
      tag: "div",
      children: [{ tag: "a", attrs: { href: "#" + label }, children: [label] }],
    });
    mount({ children: [withLink("one"), withLink("two")] });
    flush();
    const elements = slides();
    const link = elements[1]?.querySelector("a");
    expect(link).not.toBeNull();
    // The link is only unreachable if its slide is inert; jsdom does not
    // implement inert's focus routing, so the attribute is the contract.
    expect(elements[1]?.hasAttribute("inert")).toBe(true);
    expect(elements[0]?.querySelector("a")?.closest("[inert]")).toBeNull();
  });

  it("moves inert with the active slide", () => {
    mount({ children: SLIDES });
    flush();
    click(button("next"));
    const elements = slides();
    expect(elements[0]?.hasAttribute("inert")).toBe(true);
    expect(elements[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(elements[1]?.hasAttribute("inert")).toBe(false);
    expect(elements[1]?.hasAttribute("aria-hidden")).toBe(false);
  });

  it("honours slideCount over the children", () => {
    mount({ children: SLIDES, slideCount: 2 });
    flush();
    expect(slides()).toHaveLength(2);
    expect(region().getAttribute("data-count")).toBe("2");
  });

  it("renders a dot per slide with aria-current on the active one", () => {
    mount({ children: SLIDES });
    flush();
    expect(dots()).toHaveLength(3);
    expect(dots()[0]?.getAttribute("aria-current")).toBe("true");
    expect(dots()[1]?.hasAttribute("aria-current")).toBe(false);
    expect(dots()[2]?.getAttribute("aria-label")).toBe("Go to slide 3");
  });

  it("renders previous and next buttons and disables them at the ends", () => {
    mount({ children: SLIDES });
    flush();
    expect(button("previous").getAttribute("aria-label")).toBe("Previous slide");
    expect(button("next").getAttribute("aria-label")).toBe("Next slide");
    expect(button("previous").disabled).toBe(true);
    expect(button("next").disabled).toBe(false);
  });

  it("starts on defaultIndex and places the track there without animating", () => {
    mount({ children: SLIDES, defaultIndex: 1 });
    flush();
    expect(region().getAttribute("data-index")).toBe("1");
    expect(transforms()).toBe("translateX(-100%)");
  });

  it("reports a zero-slide carousel without crashing", () => {
    mount({ children: [] });
    flush();
    expect(slides()).toHaveLength(0);
    expect(dots()).toHaveLength(0);
    expect(region().getAttribute("data-count")).toBe("0");
    expect(button("next").disabled).toBe(true);
  });
});

describe("carousel navigation", () => {
  it("advances on the next button and reports the index", () => {
    const onIndexChange = vi.fn();
    mount({ children: SLIDES, onIndexChange });
    flush();
    click(button("next"));
    expect(region().getAttribute("data-index")).toBe("1");
    expect(onIndexChange).toHaveBeenCalledWith(1);
    expect(dots()[1]?.getAttribute("aria-current")).toBe("true");
  });

  it("goes back on the previous button", () => {
    mount({ children: SLIDES, defaultIndex: 2 });
    flush();
    click(button("previous"));
    expect(region().getAttribute("data-index")).toBe("1");
  });

  it("wraps with loop and refuses to advance without it", () => {
    const wrapped = mount({ children: SLIDES, defaultIndex: 2, loop: true });
    flush();
    click(button("next"));
    expect(wrapped.api.index()).toBe(0);
    wrapped.dispose();

    const plain = mount({ children: SLIDES, defaultIndex: 2 });
    flush();
    const next = plain.element.querySelector<HTMLButtonElement>('[data-part="next"]');
    expect(next?.disabled).toBe(true);
    if (next) {
      click(next);
    }
    expect(plain.element.getAttribute("data-index")).toBe("2");
    expect(plain.api.index()).toBe(2);
  });

  it("jumps from a dot", () => {
    mount({ children: SLIDES });
    flush();
    click(dots()[2] as HTMLElement);
    expect(region().getAttribute("data-index")).toBe("2");
  });

  it("follows the arrow keys on the region", () => {
    mount({ children: SLIDES });
    flush();
    expect(key("ArrowRight").defaultPrevented).toBe(true);
    flush();
    expect(region().getAttribute("data-index")).toBe("1");
    key("ArrowLeft");
    flush();
    expect(region().getAttribute("data-index")).toBe("0");
    expect(key("ArrowUp").defaultPrevented).toBe(false);
  });

  it("jumps to the ends with Home and End", () => {
    mount({ children: SLIDES });
    flush();
    key("End");
    flush();
    expect(region().getAttribute("data-index")).toBe("2");
    key("Home");
    flush();
    expect(region().getAttribute("data-index")).toBe("0");
  });

  it("uses the vertical axis when asked", () => {
    mount({ children: SLIDES, orientation: "vertical" });
    flush();
    expect(region().getAttribute("data-orientation")).toBe("vertical");
    expect(track().getAttribute("style")).toContain("flex-direction: column");
    key("ArrowDown");
    flush();
    expect(region().getAttribute("data-index")).toBe("1");
    expect(transforms()).toBe("translateY(-100%)");
    key("ArrowRight");
    flush();
    expect(region().getAttribute("data-index")).toBe("1");
  });
});

describe("carousel motion", () => {
  it("animates the track to the new slide over the motion window", () => {
    const scheduler = createManualScheduler();
    mount({ children: SLIDES, scheduler, reducedMotion: false });
    flush();
    click(button("next"));
    // The first frame has not run yet: the track is still where it was.
    expect(transforms()).toBe("translateX(0%)");
    scheduler.advance(300);
    flush();
    expect(transforms()).toBe("translateX(-100%)");
    click(button("next"));
    scheduler.advance(300);
    flush();
    expect(transforms()).toBe("translateX(-200%)");
  });

  it("lands on the target in one step when motion is reduced", () => {
    mount({ children: SLIDES, reducedMotion: true });
    flush();
    click(button("next"));
    expect(transforms()).toBe("translateX(-100%)");
  });
});

describe("carousel autoplay", () => {
  it("schedules the next slide and keeps scheduling while playing", () => {
    const { schedule, timers } = fakeSchedule();
    mount({ children: SLIDES, autoplayMs: 1000, schedule, reducedMotion: false });
    flush();
    expect(timers).toHaveLength(1);
    expect(timers[0]?.delay).toBe(1000);
    timers[0]?.run();
    flush();
    expect(region().getAttribute("data-index")).toBe("1");
    expect(timers).toHaveLength(2);
    expect(timers[1]?.delay).toBe(1000);
  });

  it("stops on focus and on hover, and resumes when they leave", () => {
    const { schedule, timers } = fakeSchedule();
    mount({ children: SLIDES, autoplayMs: 500, schedule, reducedMotion: false });
    flush();
    expect(timers).toHaveLength(1);

    region().dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    flush();
    expect(timers[0]?.cancelled).toBe(true);
    expect(timers).toHaveLength(1);
    expect(region().getAttribute("data-state")).toBe("paused");

    region().dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
    flush();
    expect(timers).toHaveLength(2);
    expect(timers[1]?.cancelled).toBe(false);

    region().dispatchEvent(new Event("pointerenter", { bubbles: false }));
    flush();
    expect(timers[1]?.cancelled).toBe(true);
    region().dispatchEvent(new Event("pointerleave", { bubbles: false }));
    flush();
    expect(timers).toHaveLength(3);
  });

  it("never runs under reduced motion or without an interval", () => {
    const reduced = fakeSchedule();
    mount({ children: SLIDES, autoplayMs: 1000, schedule: reduced.schedule, reducedMotion: true });
    flush();
    expect(reduced.timers).toHaveLength(0);

    instances.push(
      mount({
        children: SLIDES,
        autoplayMs: 0,
        schedule: reduced.schedule,
        reducedMotion: false,
      }),
    );
    flush();
    expect(reduced.timers).toHaveLength(0);
    expect(region().getAttribute("data-state")).toBe("paused");
  });

  it("stops at the last slide without loop", () => {
    const { schedule, timers } = fakeSchedule();
    mount({ children: SLIDES, autoplayMs: 100, schedule, reducedMotion: false, defaultIndex: 2 });
    flush();
    expect(timers).toHaveLength(1);
    timers[0]?.run();
    flush();
    expect(region().getAttribute("data-index")).toBe("2");
    expect(timers).toHaveLength(1);
  });

  it("cancels the pending timer when disposed", () => {
    const { schedule, timers } = fakeSchedule();
    const instance = mount({ children: SLIDES, autoplayMs: 100, schedule, reducedMotion: false });
    flush();
    expect(timers).toHaveLength(1);
    instance.dispose();
    expect(timers[0]?.cancelled).toBe(true);
  });
});

describe("carousel autoplay control", () => {
  it("renders a named play/pause button only when autoplay is configured", () => {
    const plain = mount({ children: SLIDES });
    flush();
    expect(autoplayButton(plain.element)).toBeNull();

    const instance = mount({ children: SLIDES, autoplayMs: 1000, reducedMotion: false });
    flush();
    const control = autoplayButton(instance.element);
    expect(control).not.toBeNull();
    expect(control?.getAttribute("type")).toBe("button");
    expect(control?.getAttribute("aria-label")).toBe("Pause");
    expect(control?.getAttribute("data-state")).toBe("playing");
  });

  it("pauses and resumes from the control and runs no tick while paused", () => {
    const { schedule, timers } = fakeSchedule();
    const instance = mount({ children: SLIDES, autoplayMs: 1000, schedule, reducedMotion: false });
    flush();
    expect(timers).toHaveLength(1);

    click(autoplayButton(instance.element) as HTMLElement);
    expect(region().getAttribute("data-state")).toBe("paused");
    expect(autoplayButton(instance.element)?.getAttribute("aria-label")).toBe("Play");
    expect(timers[0]?.cancelled).toBe(true);
    expect(timers).toHaveLength(1);

    // A tick the host scheduler had already queued must not advance the slide.
    timers[0]?.run();
    flush();
    expect(region().getAttribute("data-index")).toBe("0");

    click(autoplayButton(instance.element) as HTMLElement);
    expect(autoplayButton(instance.element)?.getAttribute("aria-label")).toBe("Pause");
    expect(timers).toHaveLength(2);
    expect(timers[1]?.cancelled).toBe(false);
    timers[1]?.run();
    flush();
    expect(region().getAttribute("data-index")).toBe("1");
  });

  it("keeps the carousel paused until focus and hover have both left", () => {
    const { schedule, timers } = fakeSchedule();
    mount({ children: SLIDES, autoplayMs: 500, schedule, reducedMotion: false });
    flush();
    expect(timers).toHaveLength(1);

    region().dispatchEvent(new Event("pointerenter", { bubbles: false }));
    region().dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    flush();
    expect(region().getAttribute("data-state")).toBe("paused");
    expect(timers[0]?.cancelled).toBe(true);

    // Leaving focus must not resume while the pointer is still over the region.
    region().dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
    flush();
    expect(region().getAttribute("data-state")).toBe("paused");
    expect(timers).toHaveLength(1);

    region().dispatchEvent(new Event("pointerleave", { bubbles: false }));
    flush();
    expect(region().getAttribute("data-state")).toBe("playing");
    expect(timers).toHaveLength(2);
    expect(timers[1]?.cancelled).toBe(false);
  });

  it("keeps reporting the user's choice while a transient pause holds the carousel", () => {
    const instance = mount({ children: SLIDES, autoplayMs: 500, reducedMotion: false });
    flush();

    region().dispatchEvent(new Event("pointerenter", { bubbles: false }));
    flush();
    expect(region().getAttribute("data-state")).toBe("paused");
    // The pointer paused the carousel, but the control still says what a press
    // will do: start or stop autoplay.
    expect(autoplayButton(instance.element)?.getAttribute("aria-label")).toBe("Pause");

    click(autoplayButton(instance.element) as HTMLElement);
    expect(autoplayButton(instance.element)?.getAttribute("aria-label")).toBe("Play");
    expect(autoplayButton(instance.element)?.getAttribute("data-state")).toBe("paused");

    // Leaving the pointer does not undo the user's pause.
    region().dispatchEvent(new Event("pointerleave", { bubbles: false }));
    flush();
    expect(region().getAttribute("data-state")).toBe("paused");
  });

  it("reports paused and stays still under reduced motion", () => {
    const { schedule, timers } = fakeSchedule();
    const instance = mount({ children: SLIDES, autoplayMs: 1000, schedule, reducedMotion: true });
    flush();
    expect(timers).toHaveLength(0);
    const control = autoplayButton(instance.element);
    expect(control?.getAttribute("aria-label")).toBe("Play");
    expect(control?.getAttribute("data-state")).toBe("paused");

    click(control as HTMLElement);
    expect(region().getAttribute("data-state")).toBe("paused");
    expect(timers).toHaveLength(0);
  });
});

describe("carousel swipe", () => {
  it("advances on a swipe left and goes back on a swipe right", () => {
    const instance = mount({ children: SLIDES });
    flush();
    play(horizontalSwipe(300, 220));
    expect(instance.api.index()).toBe(1);
    expect(region().getAttribute("data-index")).toBe("1");
    expect(transforms()).toBe("translateX(-100%)");
    play(horizontalSwipe(100, 180));
    expect(instance.api.index()).toBe(0);
    expect(transforms()).toBe("translateX(0%)");
  });

  it("wraps both ways on a swipe when loop is set", () => {
    const instance = mount({ children: SLIDES, loop: true });
    flush();
    // Right from the first slide wraps to the last one.
    play(horizontalSwipe(100, 180));
    expect(instance.api.index()).toBe(2);
    // Left from the last slide wraps to the first one.
    play(horizontalSwipe(300, 220));
    expect(instance.api.index()).toBe(0);
    play(horizontalSwipe(100, 180));
    expect(instance.api.index()).toBe(2);
  });

  it("does nothing on a vertical swipe when the slides are horizontal", () => {
    const instance = mount({ children: SLIDES });
    flush();
    play(verticalSwipe(100, 220));
    expect(instance.api.index()).toBe(0);
    expect(transforms()).toBe("translateX(0%)");
  });

  it("does nothing on a tap", () => {
    const instance = mount({ children: SLIDES });
    flush();
    play([
      ["down", 300, 100, 0],
      ["up", 300, 100, 50],
    ]);
    expect(instance.api.index()).toBe(0);
    expect(transforms()).toBe("translateX(0%)");
  });

  it("pauses autoplay while a horizontal gesture is in progress and resumes after", () => {
    const { schedule, timers } = fakeSchedule();
    mount({ children: SLIDES, autoplayMs: 500, schedule, reducedMotion: false });
    flush();
    expect(timers).toHaveLength(1);

    region().dispatchEvent(pointer("down", 300, 100, 0));
    region().dispatchEvent(pointer("move", 288, 100, 200));
    flush();
    expect(region().getAttribute("data-state")).toBe("paused");
    expect(timers[0]?.cancelled).toBe(true);
    expect(timers).toHaveLength(1);

    // A drag that ends without moving a slide still ends the gesture.
    region().dispatchEvent(pointer("up", 277, 100, 400));
    flush();
    expect(region().getAttribute("data-state")).toBe("playing");
    expect(timers).toHaveLength(2);
    expect(timers[1]?.cancelled).toBe(false);
  });

  it("keeps the gesture pause separate from focus and hover", () => {
    const { schedule, timers } = fakeSchedule();
    mount({ children: SLIDES, autoplayMs: 500, schedule, reducedMotion: false });
    flush();

    region().dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    flush();
    expect(timers[0]?.cancelled).toBe(true);

    // The gesture ends, but focus still holds the carousel still.
    play(shortDrag(300, 277));
    expect(region().getAttribute("data-state")).toBe("paused");
    expect(timers).toHaveLength(1);

    region().dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
    flush();
    expect(region().getAttribute("data-state")).toBe("playing");
    expect(timers).toHaveLength(2);
  });

  it("ignores the gesture when swipe is false", () => {
    const instance = mount({ children: SLIDES, swipe: false });
    flush();
    expect(region().hasAttribute("data-swipe")).toBe(false);
    play(horizontalSwipe(300, 220));
    expect(instance.api.index()).toBe(0);
    expect(transforms()).toBe("translateX(0%)");
  });

  it("settles immediately under reduced motion", () => {
    const instance = mount({ children: SLIDES });
    flush();
    stubExtent(instance, 400);

    region().dispatchEvent(pointer("down", 300, 100, 0));
    region().dispatchEvent(pointer("move", 277, 100, 200));
    flush();
    expect(trackOffset()).toBeCloseTo(-5.75, 5);

    region().dispatchEvent(pointer("up", 277, 100, 400));
    flush();
    expect(transforms()).toBe("translateX(0%)");
  });

  it("reflects the pointer delta in the track transform while dragging", () => {
    const instance = mount({ children: SLIDES });
    flush();
    stubExtent(instance, 400);

    region().dispatchEvent(pointer("down", 300, 100, 0));
    region().dispatchEvent(pointer("move", 260, 100, 100));
    flush();
    // 40px of a 400px slide is a tenth of one slide.
    expect(trackOffset()).toBeCloseTo(-10, 5);

    region().dispatchEvent(pointer("move", 200, 100, 200));
    flush();
    expect(trackOffset()).toBeCloseTo(-25, 5);

    // Clamped to one slide's width: dragging past a whole slide goes no further.
    region().dispatchEvent(pointer("move", -300, 100, 300));
    flush();
    expect(trackOffset()).toBeCloseTo(-100, 5);

    region().dispatchEvent(pointer("cancel", -300, 100, 400));
    flush();
    expect(trackOffset()).toBeCloseTo(0, 5);
  });

  it("stays undecided after a diagonal start, then follows the slides’ axis", () => {
    const instance = mount({ children: SLIDES });
    flush();
    stubExtent(instance, 400);

    // The first sample is 7,7: past the slop on the diagonal but only 7 along
    // the rail. The session’s slop is measured along the slides’ axis (the
    // foundation gets the pointer projected onto it), so the gesture is still
    // undecided and the next, clearly horizontal sample owns the track.
    region().dispatchEvent(pointer("down", 300, 100, 0));
    region().dispatchEvent(pointer("move", 307, 107, 100));
    flush();
    expect(trackOffset()).toBeCloseTo(0, 5);

    region().dispatchEvent(pointer("move", 260, 104, 200));
    flush();
    // 40px of a 400px slide, measured from the press: a tenth of one slide.
    expect(trackOffset()).toBeCloseTo(-10, 5);
  });
  it("swipes along the axis of a vertical carousel", () => {
    const instance = mount({ children: SLIDES, orientation: "vertical", defaultIndex: 1 });
    flush();
    play(verticalSwipe(300, 220));
    expect(instance.api.index()).toBe(2);
    expect(transforms()).toBe("translateY(-200%)");
    play(verticalSwipe(100, 180));
    expect(instance.api.index()).toBe(1);
  });

  it("leaves the buttons working after a swipe across the axis", () => {
    const instance = mount({ children: SLIDES });
    flush();
    play(verticalSwipe(100, 220));
    expect(instance.api.index()).toBe(0);
    click(button("next"));
    expect(instance.api.index()).toBe(1);
  });
});

describe("carousel controlled index", () => {
  it("lets the prop win until the host updates it", () => {
    const onIndexChange = vi.fn();
    const instance = mount({ children: SLIDES, index: 0, onIndexChange });
    flush();
    click(button("next"));
    expect(onIndexChange).toHaveBeenCalledWith(1);
    expect(region().getAttribute("data-index")).toBe("0");
    instance.update({ children: SLIDES, index: 1, onIndexChange });
    flush();
    expect(region().getAttribute("data-index")).toBe("1");
  });

  it("clamps a controlled index to the slide range", () => {
    mount({ children: SLIDES, index: 99 });
    flush();
    expect(region().getAttribute("data-index")).toBe("2");
    expect(dots()[2]?.getAttribute("aria-current")).toBe("true");
  });
});
describe("carousel pointer capture", () => {
  it("does not capture the pointer on press, so a control inside the region still gets its click", () => {
    const instance = carousel({ slideCount: 3, label: "Slides" });
    document.body.append(instance.element);
    flush();
    const region = instance.element as HTMLElement;
    const calls: string[] = [];
    const original = region.setPointerCapture;
    (region as unknown as { setPointerCapture: (id: number) => void }).setPointerCapture = (id: number) => {
      calls.push("capture:" + id);
      if (typeof original === "function") {
        original.call(region, id);
      }
    };
    region.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, isPrimary: true, clientX: 10, clientY: 10, bubbles: true }));
    expect(calls).toEqual([]);
    instance.dispose();
  });

  it("captures once the gesture turns into a slide", () => {
    const instance = carousel({ slideCount: 3, label: "Slides" });
    document.body.append(instance.element);
    flush();
    const region = instance.element as HTMLElement;
    const calls: number[] = [];
    (region as unknown as { setPointerCapture: (id: number) => void }).setPointerCapture = (id: number) => {
      calls.push(id);
    };
    region.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, isPrimary: true, clientX: 10, clientY: 10, bubbles: true }));
    region.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, isPrimary: true, clientX: 90, clientY: 12, bubbles: true }));
    expect(calls).toEqual([1]);
    instance.dispose();
  });
});
