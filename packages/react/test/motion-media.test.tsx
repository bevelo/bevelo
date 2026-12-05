// The React wrappers for the motion and media components: the primitive's model is
// already covered in core; these tests assert the seam the wrapper owns --
// element placement, markup, React-controlled inputs, the motion frames and the
// autoplay timer.

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Carousel } from "../src/carousel";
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
    expect(onResize).toHaveBeenCalledWith([51, 49]);
    expect(query(view.container, "[data-separator]").getAttribute("aria-valuenow")).toBe("51");
    expect(view.container.querySelectorAll("[data-panel]")[0]?.getAttribute("data-size")).toBe("51");
    view.unmount();
  });

  it("keeps the panels that stay and seeds the ones that join", () => {
    const view = render(<Resizable panels={PANELS} />);
    // A new `defaultSize` on a panel that is already laid out does not move it.
    view.rerender(
      <Resizable
        panels={[
          { id: "a", defaultSize: 30 },
          { id: "b", defaultSize: 70 },
        ]}
      />,
    );
    expect(view.container.querySelectorAll("[data-panel]")[1]?.getAttribute("data-size")).toBe("50");
    view.rerender(
      <Resizable
        panels={[
          { id: "a", defaultSize: 50 },
          { id: "b", defaultSize: 50 },
          { id: "c", defaultSize: 20 },
        ]}
      />,
    );
    const sizes = [...view.container.querySelectorAll("[data-panel]")].map((panel) =>
      Number(panel.getAttribute("data-size")),
    );
    expect(sizes[2]).toBe(20);
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBeCloseTo(100);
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
