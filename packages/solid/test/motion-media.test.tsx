// The Solid wrappers for the motion-and-media batch. The primitive's model is
// covered in core; these tests assert the Solid seam: the parts are the host's
// elements (no adapter container), a state change reaches the DOM, the keyboard
// and the pointer update it, and the two adapter-owned clocks (motion and
// autoplay) are driven through the injected scheduler and timer.

import { createSignal } from "solid-js";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Schedule, ScheduleHandle } from "@bevelo/core";
import { createManualScheduler } from "../../motion/src/index";
import { Carousel } from "../src/carousel";
import { ImageCropper } from "../src/image-cropper";
import { Resizable } from "../src/resizable";

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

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

/** jsdom here has no PointerEvent; a MouseEvent with the pointer fields works. */
function pointer(
  type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel",
  init: { readonly clientX: number; readonly clientY?: number },
): Event {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: init.clientX,
    clientY: init.clientY ?? 0,
    button: 0,
  });
  Object.defineProperty(event, "pointerId", { value: 1 });
  Object.defineProperty(event, "pointerType", { value: "mouse" });
  Object.defineProperty(event, "isPrimary", { value: true });
  return event;
}

function click(element: Element): void {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}

function key(element: Element, name: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init });
  element.dispatchEvent(event);
  return event;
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

// ---------------------------------------------------------------------------
// Resizable
// ---------------------------------------------------------------------------

const PANELS = [
  { id: "a", defaultSize: 50 },
  { id: "b", defaultSize: 50 },
] as const;

describe("Resizable (Solid)", () => {
  it("renders the group, the panels and the separator with no container", () => {
    const root = renderView(() => (
      <Resizable panels={PANELS} label="Inspector">
        <div>Left</div>
        <div>Right</div>
      </Resizable>
    ));
    const group = root.firstElementChild as HTMLElement;
    expect(group.getAttribute("role")).toBe("group");
    expect(group.getAttribute("aria-label")).toBe("Inspector");
    expect(root.children).toHaveLength(1);
    expect(root.querySelectorAll("[data-panel]")).toHaveLength(2);
    expect(root.querySelectorAll("[data-separator]")).toHaveLength(1);
    expect(query(root, "[data-panel]").textContent).toBe("Left");
    expect(query(root, "[data-separator]").getAttribute("aria-valuenow")).toBe("50");
  });

  it("moves the pair with the keyboard and reports it", () => {
    const onResize = vi.fn();
    const root = renderView(() => <Resizable panels={PANELS} onResize={onResize} />);
    key(query(root, "[data-separator]"), "ArrowRight");
    expect(onResize).toHaveBeenCalledWith([60, 40]);
    expect(query(root, "[data-separator]").getAttribute("aria-valuenow")).toBe("60");
    expect(root.querySelectorAll("[data-panel]")[0]?.getAttribute("data-size")).toBe("60");
  });

  it("drags the separator over the measured group", () => {
    const onResize = vi.fn();
    const root = renderView(() => <Resizable panels={PANELS} onResize={onResize} />);
    const group = root.firstElementChild as HTMLElement;
    Object.defineProperty(group, "clientWidth", { value: 400, configurable: true });
    const separator = query(root, "[data-separator]");
    separator.dispatchEvent(pointer("pointerdown", { clientX: 200 }));
    separator.dispatchEvent(pointer("pointermove", { clientX: 240 }));
    expect(group.getAttribute("data-state")).toBe("dragging");
    expect(root.querySelectorAll("[data-panel]")[0]?.getAttribute("data-size")).toBe("60");
    expect(onResize).not.toHaveBeenCalled();
    separator.dispatchEvent(pointer("pointerup", { clientX: 240 }));
    expect(onResize).toHaveBeenCalledWith([60, 40]);
    expect(group.getAttribute("data-state")).toBe("idle");
  });

  it("re-seeds when the signal behind the panel list changes", () => {
    const [panels, setPanels] = createSignal<readonly { id: string; defaultSize: number }[]>(PANELS);
    const root = renderView(() => <Resizable panels={panels()} />);
    setPanels([
      { id: "a", defaultSize: 30 },
      { id: "b", defaultSize: 70 },
    ]);
    expect(root.querySelectorAll("[data-panel]")[1]?.getAttribute("data-size")).toBe("70");
  });
});

// ---------------------------------------------------------------------------
// ImageCropper
// ---------------------------------------------------------------------------

describe("ImageCropper (Solid)", () => {
  it("renders the image, the crop slider and the zoom controls", () => {
    const root = renderView(() => (
      <ImageCropper src="/photo.png" aspect={1} label="Profile photo" />
    ));
    expect(root.children).toHaveLength(1);
    const viewport = query(root, "[data-viewport]");
    expect(viewport.style.overflow).toBe("hidden");
    expect(viewport.style.position).toBe("relative");
    const image = query<HTMLImageElement>(root, "img[data-image]");
    expect(image.getAttribute("src")).toBe("/photo.png");
    expect(image.getAttribute("role")).toBe("img");
    expect(image.getAttribute("aria-label")).toBe("Profile photo");
    const crop = query(root, "[data-crop]");
    expect(crop.getAttribute("role")).toBe("slider");
    expect(crop.getAttribute("aria-roledescription")).toBe("crop area");
    expect(crop.getAttribute("aria-label")).toBe("Profile photo area");
    expect(crop.getAttribute("aria-valuenow")).toBe("1");
    expect(query(root, "[data-zoom-slider]").getAttribute("aria-label")).toBe("Zoom");
    expect(root.querySelectorAll("[data-part=handle]")).toHaveLength(8);
  });

  it("zooms with the wheel listener and reports the crop", () => {
    const onChange = vi.fn();
    const root = renderView(() => <ImageCropper onChange={onChange} />);
    const viewport = query(root, "[data-viewport]");
    viewport.getBoundingClientRect = () => rect(0, 0, 200, 200);
    viewport.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100 }),
    );
    expect(query(root, "[data-slot=image-cropper]").getAttribute("data-zoom")).toBe("1.25");
    expect(query<HTMLElement>(root, "[data-image]").style.transform).toContain("scale(1.25)");
    const last = onChange.mock.calls.at(-1)?.[0];
    expect(last).toMatchObject({ zoom: 1.25 });
    expect(last.crop).toEqual({ x: 0, y: 0, width: 200, height: 200 });
  });

  it("pans with the pointer", () => {
    const root = renderView(() => <ImageCropper zoom={2} />);
    const viewport = query(root, "[data-viewport]");
    viewport.getBoundingClientRect = () => rect(0, 0, 200, 200);
    viewport.dispatchEvent(pointer("pointerdown", { clientX: 100, clientY: 100 }));
    viewport.dispatchEvent(pointer("pointermove", { clientX: 100, clientY: 100 }));
    viewport.dispatchEvent(pointer("pointermove", { clientX: 130, clientY: 90 }));
    expect(query<HTMLElement>(root, "[data-image]").style.transform).toContain(
      "translate(30px, -10px)",
    );
    expect(query(root, "[data-slot=image-cropper]").getAttribute("data-offset-x")).toBe("30");
  });

  it("keeps a controlled zoom while reporting the zoom the gesture applies", () => {
    const onChange = vi.fn();
    const [zoom, setZoom] = createSignal(2);
    const root = renderView(() => <ImageCropper zoom={zoom()} onChange={onChange} />);
    click(query(root, "[data-zoom=in]"));
    expect(query(root, "[data-slot=image-cropper]").getAttribute("data-zoom")).toBe("2");
    expect(onChange.mock.calls.at(-1)?.[0]).toMatchObject({ zoom: 2.25 });
    setZoom(2.5);
    expect(query(root, "[data-slot=image-cropper]").getAttribute("data-zoom")).toBe("2.5");
  });

  it("renders the preview only when it is asked for", () => {
    const [preview, setPreview] = createSignal(false);
    const root = renderView(() => <ImageCropper preview={preview()} />);
    expect(root.querySelector("[data-part=preview]")).toBeNull();
    setPreview(true);
    expect(root.querySelector("[data-part=preview]")).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Carousel
// ---------------------------------------------------------------------------

function region(root: ParentNode): HTMLElement {
  return query(root, '[role="region"]');
}

describe("Carousel (Solid)", () => {
  it("renders the region, one slide per slideCount and the controls", () => {
    const root = renderView(() => (
      <Carousel label="Gallery" reducedMotion>
        <div>One</div>
        <div>Two</div>
        <div>Three</div>
      </Carousel>
    ));
    const element = region(root);
    expect(element.getAttribute("aria-roledescription")).toBe("carousel");
    expect(element.getAttribute("aria-label")).toBe("Gallery");
    expect(element.getAttribute("tabindex")).toBe("0");
    expect(element.getAttribute("data-index")).toBe("0");
    expect(element.getAttribute("data-count")).toBe("3");
    expect(root.querySelectorAll("[data-part=slide]")).toHaveLength(3);
    expect(root.querySelectorAll("[data-part=dot]")).toHaveLength(3);
    expect(query(root, "[data-part=slide]").textContent).toBe("One");
    expect(query(root, "[data-part=previous]").hasAttribute("disabled")).toBe(true);
    expect(root.querySelector("[data-part=autoplay]")).toBeNull();
  });

  it("advances on the next button and the arrow keys", () => {
    const onChange = vi.fn();
    const root = renderView(() => (
      <Carousel label="Gallery" reducedMotion onChange={onChange}>
        <div>One</div>
        <div>Two</div>
        <div>Three</div>
      </Carousel>
    ));
    click(query(root, "[data-part=next]"));
    expect(region(root).getAttribute("data-index")).toBe("1");
    expect(onChange).toHaveBeenCalledWith(1);
    // Solid sets `inert` as a DOM property (its spread treats the boolean
    // attributes that way); the property is the contract here.
    // A removed property is null in this DOM, so the check is on truthiness.
    expect(
      Boolean((root.querySelectorAll("[data-part=slide]")[1] as HTMLElement).inert),
    ).toBe(false);
    expect(
      Boolean((root.querySelectorAll("[data-part=slide]")[0] as HTMLElement).inert),
    ).toBe(true);
    key(region(root), "End");
    expect(region(root).getAttribute("data-index")).toBe("2");
    key(region(root), "Home");
    expect(region(root).getAttribute("data-index")).toBe("0");
  });

  it("animates the track through the injected scheduler", () => {
    const scheduler = createManualScheduler();
    const root = renderView(() => (
      <Carousel label="Gallery" scheduler={scheduler} reducedMotion={false}>
        <div>One</div>
        <div>Two</div>
        <div>Three</div>
      </Carousel>
    ));
    click(query(root, "[data-part=next]"));
    expect(query<HTMLElement>(root, "[data-part=track]").style.transform).toBe("translateX(0%)");
    scheduler.advance(300);
    expect(query<HTMLElement>(root, "[data-part=track]").style.transform).toBe(
      "translateX(-100%)",
    );
  });

  it("schedules autoplay and reschedules per slide", () => {
    const { schedule, timers } = fakeSchedule();
    const root = renderView(() => (
      <Carousel label="Gallery" autoplayMs={1000} schedule={schedule} reducedMotion={false}>
        <div>One</div>
        <div>Two</div>
        <div>Three</div>
      </Carousel>
    ));
    expect(timers).toHaveLength(1);
    expect(timers[0]?.delay).toBe(1000);
    timers[0]?.run();
    expect(region(root).getAttribute("data-index")).toBe("1");
    expect(timers).toHaveLength(2);
    expect(query(root, "[data-part=autoplay]").getAttribute("aria-label")).toBe("Pause");
  });

  it("pauses from the control and keeps a controlled index until the signal moves it", () => {
    const { schedule, timers } = fakeSchedule();
    const [index, setIndex] = createSignal(0);
    const onChange = vi.fn();
    const root = renderView(() => (
      <Carousel
        index={index()}
        onChange={onChange}
        autoplayMs={500}
        schedule={schedule}
        reducedMotion={false}
      >
        <div>One</div>
        <div>Two</div>
        <div>Three</div>
      </Carousel>
    ));
    click(query(root, "[data-part=autoplay]"));
    expect(region(root).getAttribute("data-state")).toBe("paused");
    expect(timers[0]?.cancelled).toBe(true);
    click(query(root, "[data-part=next]"));
    expect(onChange).toHaveBeenCalledWith(1);
    expect(region(root).getAttribute("data-index")).toBe("0");
    setIndex(1);
    expect(region(root).getAttribute("data-index")).toBe("1");
  });

  it("accepts the description children the Solid examples pass", () => {
    const slides: readonly string[] = ["Slide one", "Slide two"];
    const root = renderView(() => <Carousel label="Gallery" reducedMotion children={slides} />);
    expect(root.querySelectorAll("[data-part=slide]")).toHaveLength(2);
    expect(query(root, "[data-part=slide]").textContent).toBe("Slide one");
  });
});
