// The React wrappers for the motion and media components: the primitive's model is
// already covered in core; these tests assert the seam the wrapper owns --
// element placement, markup, React-controlled inputs, the motion frames and the
// autoplay timer.

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualScheduler } from "@bevelo/motion";
import type { Schedule, ScheduleHandle } from "@bevelo/core";
import { Carousel } from "../src/carousel";
import { ImageCropper } from "../src/image-cropper";
import { Resizable } from "../src/resizable";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: React.ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

function query<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (element === null) {
    throw new Error(`expected to find \`${selector}\``);
  }
  return element;
}

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return {
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({}),
  } as DOMRect;
}

/** jsdom in this package has no PointerEvent; a MouseEvent with the pointer fields works. */
function pointer(
  type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel",
  init: { readonly clientX: number; readonly clientY?: number; readonly pointerId?: number },
): Event {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: init.clientX,
    clientY: init.clientY ?? 0,
    button: 0,
  });
  Object.defineProperty(event, "pointerId", { value: init.pointerId ?? 1 });
  Object.defineProperty(event, "pointerType", { value: "mouse" });
  Object.defineProperty(event, "isPrimary", { value: true });
  return event;
}

function click(element: Element): void {
  act(() => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

function key(element: Element, name: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init });
  act(() => {
    element.dispatchEvent(event);
  });
  return event;
}

afterEach(() => {
  document.body.innerHTML = "";
});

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

// ---------------------------------------------------------------------------
// Resizable
// ---------------------------------------------------------------------------

const PANELS = [
  { id: "a", defaultSize: 50 },
  { id: "b", defaultSize: 50 },
] as const;

describe("Resizable", () => {
  it("renders the group, the panels and the separator", () => {
    const view = render(
      <Resizable panels={PANELS} label="Inspector">
        <div>Left</div>
        <div>Right</div>
      </Resizable>,
    );
    const group = view.container.firstElementChild as HTMLElement;
    expect(group.getAttribute("role")).toBe("group");
    expect(group.getAttribute("aria-label")).toBe("Inspector");
    expect(group.getAttribute("data-direction")).toBe("horizontal");
    expect(view.container.querySelectorAll("[data-panel]")).toHaveLength(2);
    expect(view.container.querySelectorAll("[data-separator]")).toHaveLength(1);
    expect(query(view.container, "[data-panel]").textContent).toBe("Left");
    expect(view.container.querySelectorAll("[data-panel]")[1]?.textContent).toBe("Right");
    expect(query(view.container, "[data-separator]").getAttribute("aria-valuenow")).toBe("50");
    view.unmount();
  });

  it("moves the pair with the keyboard and reports it once", () => {
    const onResize = vi.fn();
    const view = render(<Resizable panels={PANELS} onResize={onResize} />);
    key(query(view.container, "[data-separator]"), "ArrowRight");
    expect(onResize).toHaveBeenCalledWith([60, 40]);
    expect(query(view.container, "[data-separator]").getAttribute("aria-valuenow")).toBe("60");
    expect(view.container.querySelectorAll("[data-panel]")[0]?.getAttribute("data-size")).toBe("60");
    view.unmount();
  });

  it("drags the separator over the group's measured length", () => {
    const onResize = vi.fn();
    const view = render(<Resizable panels={PANELS} onResize={onResize} />);
    const group = view.container.firstElementChild as HTMLElement;
    Object.defineProperty(group, "clientWidth", { value: 400, configurable: true });
    const separator = query(view.container, "[data-separator]");
    act(() => {
      separator.dispatchEvent(pointer("pointerdown", { clientX: 200 }));
      separator.dispatchEvent(pointer("pointermove", { clientX: 240 }));
    });
    expect(group.getAttribute("data-state")).toBe("dragging");
    expect(view.container.querySelectorAll("[data-panel]")[0]?.getAttribute("data-size")).toBe("60");
    expect(onResize).not.toHaveBeenCalled();
    act(() => {
      separator.dispatchEvent(pointer("pointerup", { clientX: 240 }));
    });
    expect(onResize).toHaveBeenCalledWith([60, 40]);
    expect(group.getAttribute("data-state")).toBe("idle");
    view.unmount();
  });

  it("re-seeds when the host replaces the panels", () => {
    const view = render(<Resizable panels={PANELS} />);
    view.rerender(
      <Resizable
        panels={[
          { id: "a", defaultSize: 30 },
          { id: "b", defaultSize: 70 },
        ]}
      />,
    );
    expect(view.container.querySelectorAll("[data-panel]")[1]?.getAttribute("data-size")).toBe("70");
    view.unmount();
  });
});

// ---------------------------------------------------------------------------
// ImageCropper
// ---------------------------------------------------------------------------

describe("ImageCropper", () => {
  it("renders the image, the crop slider and the zoom controls", () => {
    const view = render(<ImageCropper src="/photo.png" aspect={1} label="Profile photo" />);
    const root = query(view.container, "[data-slot=image-cropper]");
    const viewport = query(view.container, "[data-viewport]");
    expect(viewport.style.overflow).toBe("hidden");
    expect(viewport.style.position).toBe("relative");
    const image = query<HTMLImageElement>(view.container, "img[data-image]");
    expect(image.getAttribute("src")).toBe("/photo.png");
    expect(image.getAttribute("role")).toBe("img");
    expect(image.getAttribute("aria-label")).toBe("Profile photo");
    expect(image.getAttribute("alt")).toBe("");
    const crop = query(view.container, "[data-crop]");
    expect(crop.getAttribute("role")).toBe("slider");
    expect(crop.getAttribute("aria-roledescription")).toBe("crop area");
    expect(crop.getAttribute("aria-label")).toBe("Profile photo area");
    expect(crop.getAttribute("aria-valuenow")).toBe("1");
    const slider = query<HTMLInputElement>(view.container, "[data-zoom-slider]");
    expect(slider.getAttribute("aria-label")).toBe("Zoom");
    expect(slider.getAttribute("value")).toBe("1");
    expect(root.getAttribute("data-state")).toBe("idle");
    view.unmount();
  });

  it("zooms with the buttons and reports the crop", () => {
    const onChange = vi.fn();
    const view = render(<ImageCropper onChange={onChange} />);
    const viewport = query(view.container, "[data-viewport]");
    viewport.getBoundingClientRect = () => rect(0, 0, 200, 200);
    act(() => {
      viewport.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100 }));
    });
    expect(query(view.container, "[data-slot=image-cropper]").getAttribute("data-zoom")).toBe("1.25");
    expect(query<HTMLElement>(view.container, "[data-image]").style.transform).toContain("scale(1.25)");
    expect(onChange).toHaveBeenCalled();
    const last = onChange.mock.calls.at(-1)?.[0];
    expect(last).toMatchObject({ zoom: 1.25 });
    expect(last.crop).toEqual({ x: 0, y: 0, width: 200, height: 200 });
    view.unmount();
  });

  it("pans with the pointer through the viewport's own listeners", () => {
    const view = render(<ImageCropper zoom={2} />);
    const viewport = query(view.container, "[data-viewport]");
    viewport.getBoundingClientRect = () => rect(0, 0, 200, 200);
    act(() => {
      viewport.dispatchEvent(pointer("pointerdown", { clientX: 100, clientY: 100 }));
      viewport.dispatchEvent(pointer("pointermove", { clientX: 100, clientY: 100 }));
      viewport.dispatchEvent(pointer("pointermove", { clientX: 130, clientY: 90 }));
    });
    expect(query<HTMLElement>(view.container, "[data-image]").style.transform).toContain(
      "translate(30px, -10px)",
    );
    expect(query(view.container, "[data-slot=image-cropper]").getAttribute("data-offset-x")).toBe("30");
    view.unmount();
  });

  it("keeps a controlled zoom while reporting the zoom the gesture applies", () => {
    const onChange = vi.fn();
    const view = render(<ImageCropper zoom={2} onChange={onChange} />);
    click(query(view.container, "[data-zoom=in]"));
    expect(query(view.container, "[data-slot=image-cropper]").getAttribute("data-zoom")).toBe("2");
    expect(onChange.mock.calls.at(-1)?.[0]).toMatchObject({ zoom: 2.25 });
    view.rerender(<ImageCropper zoom={2.5} onChange={onChange} />);
    expect(query(view.container, "[data-slot=image-cropper]").getAttribute("data-zoom")).toBe("2.5");
    view.unmount();
  });

  it("renders the preview only when it is asked for", () => {
    const view = render(<ImageCropper preview={false} />);
    expect(view.container.querySelector("[data-part=preview]")).toBeNull();
    view.rerender(<ImageCropper preview />);
    expect(view.container.querySelector("[data-part=preview]")).not.toBeNull();
    view.unmount();
  });
});

// ---------------------------------------------------------------------------
// Carousel
// ---------------------------------------------------------------------------

const SLIDES = [
  <div key="one">One</div>,
  <div key="two">Two</div>,
  <div key="three">Three</div>,
];

function region(root: ParentNode): HTMLElement {
  return query(root, '[role="region"]');
}

function trackTransform(root: ParentNode): string {
  return query<HTMLElement>(root, '[data-part="track"]').style.transform;
}

describe("Carousel", () => {
  it("renders the region, one slide per count and the controls", () => {
    const view = render(
      <Carousel label="Gallery" reducedMotion>
        {SLIDES}
      </Carousel>,
    );
    const element = region(view.container);
    expect(element.getAttribute("aria-roledescription")).toBe("carousel");
    expect(element.getAttribute("aria-label")).toBe("Gallery");
    expect(element.getAttribute("tabindex")).toBe("0");
    expect(element.getAttribute("data-index")).toBe("0");
    expect(element.getAttribute("data-count")).toBe("3");
    expect(view.container.querySelectorAll("[data-part=slide]")).toHaveLength(3);
    expect(view.container.querySelectorAll("[data-part=dot]")).toHaveLength(3);
    expect(query(view.container, "[data-part=slide]").textContent).toBe("One");
    expect(query(view.container, "[data-part=previous]").hasAttribute("disabled")).toBe(true);
    expect(query(view.container, "[data-part=next]").hasAttribute("disabled")).toBe(false);
    expect(view.container.querySelector("[data-part=autoplay]")).toBeNull();
    view.unmount();
  });

  it("advances on the next button and the arrow keys", () => {
    const onChange = vi.fn();
    const view = render(
      <Carousel label="Gallery" reducedMotion onChange={onChange}>
        {SLIDES}
      </Carousel>,
    );
    click(query(view.container, "[data-part=next]"));
    expect(region(view.container).getAttribute("data-index")).toBe("1");
    expect(onChange).toHaveBeenCalledWith(1);
    expect(view.container.querySelectorAll("[data-part=slide]")[1]?.hasAttribute("inert")).toBe(false);
    expect(view.container.querySelectorAll("[data-part=slide]")[0]?.hasAttribute("inert")).toBe(true);
    key(region(view.container), "End");
    expect(region(view.container).getAttribute("data-index")).toBe("2");
    key(region(view.container), "Home");
    expect(region(view.container).getAttribute("data-index")).toBe("0");
    view.unmount();
  });

  it("animates the track through the injected scheduler", () => {
    const scheduler = createManualScheduler();
    const view = render(
      <Carousel label="Gallery" scheduler={scheduler} reducedMotion={false}>
        {SLIDES}
      </Carousel>,
    );
    click(query(view.container, "[data-part=next]"));
    expect(trackTransform(view.container)).toBe("translateX(0%)");
    act(() => {
      scheduler.advance(300);
    });
    expect(trackTransform(view.container)).toBe("translateX(-100%)");
    view.unmount();
  });

  it("schedules autoplay and reschedules per slide", () => {
    const { schedule, timers } = fakeSchedule();
    const view = render(
      <Carousel label="Gallery" autoplayMs={1000} schedule={schedule} reducedMotion={false}>
        {SLIDES}
      </Carousel>,
    );
    expect(timers).toHaveLength(1);
    expect(timers[0]?.delay).toBe(1000);
    act(() => timers[0]?.run());
    expect(region(view.container).getAttribute("data-index")).toBe("1");
    expect(timers).toHaveLength(2);
    expect(query(view.container, "[data-part=autoplay]").getAttribute("aria-label")).toBe("Pause");
    view.unmount();
    expect(timers[1]?.cancelled).toBe(true);
  });

  it("pauses from the control and keeps a controlled index until the host moves it", () => {
    const { schedule, timers } = fakeSchedule();
    const onChange = vi.fn();
    const view = render(
      <Carousel
        index={0}
        onChange={onChange}
        autoplayMs={500}
        schedule={schedule}
        reducedMotion={false}
      >
        {SLIDES}
      </Carousel>,
    );
    click(query(view.container, "[data-part=autoplay]"));
    expect(region(view.container).getAttribute("data-state")).toBe("paused");
    expect(timers[0]?.cancelled).toBe(true);
    click(query(view.container, "[data-part=next]"));
    expect(onChange).toHaveBeenCalledWith(1);
    expect(region(view.container).getAttribute("data-index")).toBe("0");
    view.rerender(
      <Carousel
        index={1}
        onChange={onChange}
        autoplayMs={500}
        schedule={schedule}
        reducedMotion={false}
      >
        {SLIDES}
      </Carousel>,
    );
    expect(region(view.container).getAttribute("data-index")).toBe("1");
    view.unmount();
  });

  it("renders the play control only when autoplay is configured", () => {
    const view = render(
      <Carousel label="Gallery" autoplayMs={1000} reducedMotion>
        {SLIDES}
      </Carousel>,
    );
    const control = query(view.container, "[data-part=autoplay]");
    expect(control.getAttribute("aria-label")).toBe("Play");
    expect(control.getAttribute("data-state")).toBe("paused");
    expect(control.textContent).toBe("Play");
    view.unmount();
  });
});
