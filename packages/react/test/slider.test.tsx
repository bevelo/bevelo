// The slider on the headless path: the primitive's value, range maths and drag
// state on React-rendered elements.

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Slider, SliderControl, SliderThumb, SliderTrack } from "../src/slider";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    readonly isPrimary: boolean;

    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
      this.pointerType = init.pointerType ?? "mouse";
      this.isPrimary = init.isPrimary ?? true;
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}
if (typeof Element !== "undefined" && !Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
}

const BOX = { left: 0, top: 0, width: 100, height: 20, right: 100, bottom: 20, x: 0, y: 0 };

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

afterEach(() => {
  document.body.innerHTML = "";
});

function rootOf(host: HTMLElement): HTMLElement {
  const element = host.querySelector<HTMLElement>('[role="slider"]');
  if (element === null) {
    throw new Error("no slider");
  }
  return element;
}

function pointer(target: Element, type: string, clientX: number): void {
  act(() => {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX,
        clientY: 5,
        pointerId: 1,
      }),
    );
  });
}

function mouse(target: Element, type: string, clientX: number): void {
  act(() => {
    target.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX,
        clientY: 5,
      }),
    );
  });
}

function key(target: Element, name: string): void {
  act(() => {
    target.dispatchEvent(
      new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
    );
  });
}

describe("Slider", () => {
  it("renders the root's contract and its own track, fill and thumb", () => {
    const view = render(<Slider label="Volume" defaultValue={40} />);
    const root = rootOf(view.container);
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("aria-valuemin")).toBe("0");
    expect(root.getAttribute("aria-valuemax")).toBe("100");
    expect(root.getAttribute("aria-valuenow")).toBe("40");
    expect(root.getAttribute("aria-label")).toBe("Volume");
    expect(root.getAttribute("data-state")).toBe("idle");
    const track = root.querySelector("[data-part=track]");
    expect(track).not.toBeNull();
    expect(track?.querySelector("[data-part=fill]")?.getAttribute("data-percent")).toBe("40");
    expect(root.querySelector("[data-part=thumb]")?.getAttribute("data-percent")).toBe("40");
    view.unmount();
  });

  it("applies a changed range without recreating the root", () => {
    const view = render(<Slider min={0} max={100} defaultValue={10} />);
    const root = rootOf(view.container);
    view.rerender(<Slider min={0} max={200} defaultValue={10} />);
    expect(rootOf(view.container)).toBe(root);
    expect(root.getAttribute("aria-valuemax")).toBe("200");
    view.unmount();
  });

  it("steps with the keyboard and reports each value", () => {
    const onChange = vi.fn();
    const view = render(<Slider defaultValue={10} step={5} onChange={onChange} />);
    const root = rootOf(view.container);
    key(root, "ArrowRight");
    expect(onChange).toHaveBeenLastCalledWith(15);
    expect(root.getAttribute("aria-valuenow")).toBe("15");
    key(root, "PageUp");
    expect(root.getAttribute("aria-valuenow")).toBe("65");
    key(root, "Home");
    expect(root.getAttribute("aria-valuenow")).toBe("0");
    key(root, "End");
    expect(root.getAttribute("aria-valuenow")).toBe("100");
    view.unmount();
  });

  it("drags from the pressed point and settles on release", () => {
    const view = render(<Slider label="Volume" defaultValue={50} />);
    const root = rootOf(view.container);
    root.getBoundingClientRect = () => ({ ...BOX, toJSON: () => ({}) }) as DOMRect;
    const thumb = root.querySelector("[data-part=thumb]")!;
    pointer(thumb, "pointerdown", 75);
    expect(root.getAttribute("data-state")).toBe("dragging");
    expect(root.getAttribute("aria-valuenow")).toBe("75");
    expect(thumb.getAttribute("data-percent")).toBe("75");
    pointer(root, "pointermove", 20);
    expect(root.getAttribute("aria-valuenow")).toBe("20");
    pointer(root, "pointerup", 20);
    expect(root.getAttribute("data-state")).toBe("idle");
    expect(root.getAttribute("aria-valuenow")).toBe("20");
    view.unmount();
  });

  it("focuses the root and captures the pointer through the adapter", () => {
    const view = render(<Slider label="Volume" defaultValue={50} />);
    const root = rootOf(view.container);
    root.getBoundingClientRect = () => ({ ...BOX, toJSON: () => ({}) }) as DOMRect;
    const capture = vi.fn();
    const release = vi.fn();
    root.setPointerCapture = capture;
    root.releasePointerCapture = release;

    pointer(root, "pointerdown", 75);
    expect(document.activeElement).toBe(root);
    expect(capture).toHaveBeenCalledWith(1);
    pointer(root, "pointerup", 75);
    expect(release).toHaveBeenCalledWith(1);
    view.unmount();
  });

  it("reports a controlled gesture without moving the thumb", () => {
    const onChange = vi.fn();
    const view = render(<Slider label="Volume" value={50} onChange={onChange} />);
    const root = rootOf(view.container);
    key(root, "ArrowRight");
    expect(onChange).toHaveBeenLastCalledWith(51);
    expect(root.getAttribute("aria-valuenow")).toBe("50");
    view.rerender(<Slider label="Volume" value={60} onChange={onChange} />);
    expect(root.getAttribute("aria-valuenow")).toBe("60");
    view.unmount();
  });

  it("refuses the drag while disabled", () => {
    const view = render(<Slider label="Volume" defaultValue={50} disabled />);
    const root = rootOf(view.container);
    root.getBoundingClientRect = () => ({ ...BOX, toJSON: () => ({}) }) as DOMRect;
    expect(root.hasAttribute("tabindex")).toBe(false);
    pointer(root.querySelector("[data-part=thumb]")!, "pointerdown", 25);
    expect(root.getAttribute("aria-valuenow")).toBe("50");
    expect(root.getAttribute("data-state")).toBe("idle");
    view.unmount();
  });

  it("keeps the hidden form carrier in step with the value", () => {
    const view = render(<Slider label="Volume" name="volume" defaultValue={30} />);
    const input = view.container.querySelector<HTMLInputElement>("input");
    expect(input?.type).toBe("hidden");
    expect(input?.name).toBe("volume");
    expect(input?.value).toBe("30");
    key(rootOf(view.container), "ArrowRight");
    expect(view.container.querySelector<HTMLInputElement>("input")?.value).toBe("31");
    view.unmount();
  });

  it("honours the render escape hatch on the root", () => {
    const view = render(
      <Slider
        label="Volume"
        defaultValue={20}
        render={(part) => <section {...part} data-own="root" />}
      />,
    );
    const root = rootOf(view.container);
    expect(root.tagName).toBe("SECTION");
    expect(root.getAttribute("data-own")).toBe("root");
    expect(root.getAttribute("aria-valuenow")).toBe("20");
    view.unmount();
  });

  it("treats mouse-only input as the same drag", () => {
    const view = render(<Slider label="Volume" defaultValue={30} />);
    const root = rootOf(view.container);
    root.getBoundingClientRect = () => ({ ...BOX, toJSON: () => ({}) }) as DOMRect;
    mouse(root, "mousedown", 20);
    expect(root.getAttribute("aria-valuenow")).toBe("20");
    mouse(root, "mousemove", 90);
    expect(root.getAttribute("aria-valuenow")).toBe("90");
    mouse(root, "mouseup", 90);
    expect(root.getAttribute("data-state")).toBe("idle");
    view.unmount();
  });

  it("does not count a real pointer gesture twice through compatibility mouse events", () => {
    const view = render(<Slider label="Volume" defaultValue={30} />);
    const root = rootOf(view.container);
    root.getBoundingClientRect = () => ({ ...BOX, toJSON: () => ({}) }) as DOMRect;
    pointer(root, "pointerdown", 20);
    mouse(root, "mousedown", 20);
    pointer(root, "pointermove", 40);
    mouse(root, "mousemove", 90);
    expect(root.getAttribute("aria-valuenow")).toBe("40");
    pointer(root, "pointerup", 40);
    mouse(root, "mouseup", 90);
    expect(root.getAttribute("aria-valuenow")).toBe("40");
    view.unmount();
  });

  it("accepts the onValueChange alias", () => {
    const onValueChange = vi.fn();
    const view = render(<Slider defaultValue={10} onValueChange={onValueChange} />);
    key(rootOf(view.container), "ArrowRight");
    expect(onValueChange).toHaveBeenLastCalledWith(11);
    view.unmount();
  });

  it("tracks window-level pointer moves outside the slider and keeps labeled thumbs accessible", () => {
    const view = render(
      <Slider min={0} max={100} defaultValue={25}>
        <SliderControl>
          <SliderTrack>
            <SliderThumb aria-label="Playhead" />
          </SliderTrack>
        </SliderControl>
      </Slider>,
    );
    const root = rootOf(view.container);
    root.getBoundingClientRect = () => ({ ...BOX, toJSON: () => ({}) }) as DOMRect;
    const thumb = root.querySelector<HTMLElement>("[data-part=thumb]")!;
    expect(thumb.getAttribute("aria-label")).toBe("Playhead");
    expect(thumb.getAttribute("aria-hidden")).toBeNull();
    expect(thumb.getAttribute("style")).toContain("inset-inline: calc(25% - 50%) calc(50% - 25%)");

    pointer(thumb, "pointerdown", 25);
    act(() => {
      window.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          cancelable: true,
          clientX: 80,
          clientY: 200,
          pointerId: 1,
        }),
      );
    });
    expect(root.getAttribute("aria-valuenow")).toBe("80");
    act(() => {
      window.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          cancelable: true,
          clientX: 80,
          clientY: 200,
          pointerId: 1,
        }),
      );
    });
    expect(root.getAttribute("data-state")).toBe("idle");
    view.unmount();
  });

  it("places parts the host wrapped in its own components", () => {
    function MyControl() {
      return (
        <SliderControl data-mine="">
          <SliderTrack>
            <SliderThumb />
          </SliderTrack>
        </SliderControl>
      );
    }
    const onValueChange = vi.fn();
    const view = render(
      <Slider defaultValue={10} onValueChange={onValueChange}>
        <MyControl />
      </Slider>,
    );
    const roots = view.container.querySelectorAll('[role="slider"]');
    expect(roots).toHaveLength(1);
    expect(roots[0]?.hasAttribute("data-mine")).toBe(true);
    expect(roots[0]?.querySelectorAll("[data-part=thumb]")).toHaveLength(1);
    key(roots[0] as HTMLElement, "ArrowRight");
    expect(onValueChange).toHaveBeenLastCalledWith(11);
    view.unmount();
  });
});
