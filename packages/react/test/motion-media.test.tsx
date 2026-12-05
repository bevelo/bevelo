// The React wrappers for the motion and media components: the primitive's model is
// already covered in core; these tests assert the seam the wrapper owns --
// element placement, markup, React-controlled inputs, the motion frames and the
// autoplay timer.

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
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

describe("Carousel", () => {
  it("renders a named region of slides with Previous, Next and a tablist of indicators", () => {
    const view = render(<Carousel label="Gallery">{SLIDES}</Carousel>);
    const element = region(view.container);
    expect(element.getAttribute("aria-roledescription")).toBe("carousel");
    expect(element.getAttribute("aria-label")).toBe("Gallery");
    const slides = view.container.querySelectorAll('[data-slot="carousel-item"]');
    expect(slides).toHaveLength(3);
    expect(slides[1]?.getAttribute("aria-label")).toBe("2 of 3");
    expect(slides[1]?.getAttribute("aria-roledescription")).toBe("slide");
    expect(view.container.querySelectorAll('[role="tab"]')).toHaveLength(3);
    const previous = query(view.container, '[data-slot="carousel-previous"]');
    expect(previous.getAttribute("aria-disabled")).toBe("true");
    expect(previous.hasAttribute("disabled")).toBe(false);
    expect(view.container.querySelector('[data-slot="carousel-play-toggle"]')).toBeNull();
    view.unmount();
  });

  it("reports each page change with why, and a canceled change stays", () => {
    const changes: [number, string][] = [];
    let cancel = false;
    const view = render(
      <Carousel
        label="Gallery"
        onPageChange={(page, details) => {
          changes.push([page, details.reason]);
          if (cancel) details.cancel();
        }}
      >
        {SLIDES}
      </Carousel>,
    );
    click(query(view.container, '[data-slot="carousel-next"]'));
    expect(changes).toEqual([[2, "next-press"]]);
    expect(query(view.container, '[role="tab"][aria-selected="true"]').getAttribute("aria-label")).toBe("Slide 2");
    cancel = true;
    click(view.container.querySelectorAll('[role="tab"]')[2] as Element);
    expect(changes[1]).toEqual([3, "item-press"]);
    expect(query(view.container, '[role="tab"][aria-selected="true"]').getAttribute("aria-label")).toBe("Slide 2");
    view.unmount();
  });

  it("keeps a controlled page until the host moves it", () => {
    const onPageChange = vi.fn();
    const view = render(
      <Carousel label="Gallery" page={1} onPageChange={onPageChange}>
        {SLIDES}
      </Carousel>,
    );
    click(query(view.container, '[data-slot="carousel-next"]'));
    expect(onPageChange).toHaveBeenCalledWith(2, expect.objectContaining({ reason: "next-press" }));
    expect(query(view.container, '[role="tab"][aria-selected="true"]').getAttribute("aria-label")).toBe("Slide 1");
    view.rerender(
      <Carousel label="Gallery" page={2} onPageChange={onPageChange}>
        {SLIDES}
      </Carousel>,
    );
    expect(query(view.container, '[role="tab"][aria-selected="true"]').getAttribute("aria-label")).toBe("Slide 2");
    view.unmount();
  });

  it("disabled, it drops its roles and hides its controls", () => {
    const view = render(
      <Carousel label="Gallery" disabled>
        {SLIDES}
      </Carousel>,
    );
    expect(view.container.querySelector('[role="region"]')).toBeNull();
    expect(query(view.container, '[data-slot="carousel-item"]').hasAttribute("role")).toBe(false);
    expect(query(view.container, '[data-slot="carousel-next"]').hidden).toBe(true);
    view.unmount();
  });
});
