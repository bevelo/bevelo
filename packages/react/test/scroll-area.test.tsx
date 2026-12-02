// The scroll area on the headless path: the primitive owns the geometry, the
// scheduler frame and the instance API; React owns every element. These tests
// pin the markup the view-based component produced and the controller seam the
// playground's stick-to-bottom tile uses.

import { act, createRef } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
  createScrollAreaController,
} from "../src/scroll-area";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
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

/** Scroll reporting is batched through a scheduler frame, so a test waits one. */
const frame = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => resolve());
      return;
    }
    setTimeout(resolve, 25);
  });

function stub(element: Element, name: string, value: number): void {
  Object.defineProperty(element, name, { value, configurable: true, writable: true });
}

function box(viewport: HTMLElement, heights: { client: number; content: number }): void {
  stub(viewport, "clientWidth", 400);
  stub(viewport, "clientHeight", heights.client);
  stub(viewport, "scrollWidth", 400);
  stub(viewport, "scrollHeight", heights.content);
  stub(viewport, "scrollTop", 0);
  stub(viewport, "scrollLeft", 0);
}

const viewportOf = (root: HTMLElement): HTMLElement => {
  const found = root.querySelector<HTMLElement>("[data-viewport]");
  if (found === null) {
    throw new Error("no viewport");
  }
  return found;
};

const thumbOf = (root: HTMLElement, axis: "vertical" | "horizontal"): HTMLElement => {
  const found = root.querySelector<HTMLElement>(`[data-thumb][data-axis="${axis}"]`);
  if (found === null) {
    throw new Error("no thumb");
  }
  return found;
};

describe("ScrollArea", () => {
  it("renders a named region, a viewport, both bars and their thumbs", () => {
    const view = render(
      <ScrollArea label="Activity">
        <p data-slot="row">One</p>
      </ScrollArea>,
    );
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("role")).toBe("region");
    expect(root.getAttribute("data-slot")).toBe("scroll-area");
    expect(root.getAttribute("aria-label")).toBe("Activity");
    expect(root.getAttribute("data-orientation")).toBe("vertical");
    expect(root.getAttribute("style")).toContain("position: relative");

    const viewport = viewportOf(root);
    expect(viewport.getAttribute("style")).toContain("overflow-y: auto");
    expect(viewport.querySelector("[data-content] [data-slot=row]")?.textContent).toBe("One");
    // The bars start hidden: nothing has been measured yet.
    expect(root.querySelector('[data-scrollbar][data-axis="vertical"]')?.hasAttribute("hidden")).toBe(
      true,
    );
    expect(root.querySelector('[data-scrollbar][data-axis="horizontal"]')?.hasAttribute("hidden")).toBe(
      true,
    );
    expect(thumbOf(root, "vertical").getAttribute("role")).toBe("scrollbar");
    view.unmount();
  });

  it("describes the scroll from a sync through the controller", () => {
    const scroll = createScrollAreaController();
    const ref = createRef<HTMLElement>();
    const view = render(<ScrollArea ref={ref} controller={scroll} label="Log" />);
    const root = view.container.firstElementChild as HTMLElement;
    box(viewportOf(root), { client: 400, content: 1600 });

    act(() => {
      scroll.sync();
    });
    expect(root.getAttribute("tabindex")).toBe("0");
    expect(root.hasAttribute("data-scrollable-y")).toBe(true);
    expect(thumbOf(root, "vertical").getAttribute("aria-valuemax")).toBe("1200");
    expect(thumbOf(root, "vertical").getAttribute("style")).toContain("height: 25%");
    expect(ref.current).toBe(root);
    view.unmount();
  });

  it("coalesces a burst of scroll events into one report and one render", async () => {
    const onScroll = vi.fn();
    const view = render(<ScrollArea label="Log" onScroll={onScroll} />);
    const root = view.container.firstElementChild as HTMLElement;
    const viewport = viewportOf(root);
    box(viewport, { client: 400, content: 1600 });

    viewport.scrollTop = 600;
    act(() => {
      viewport.dispatchEvent(new Event("scroll"));
    });
    // The frame has not run yet.
    expect(onScroll).not.toHaveBeenCalled();
    viewport.scrollTop = 900;
    act(() => {
      viewport.dispatchEvent(new Event("scroll"));
    });
    await act(frame);
    expect(onScroll).toHaveBeenCalledTimes(1);
    expect(onScroll).toHaveBeenLastCalledWith({ x: 0, y: 900 });
    expect(root.getAttribute("data-scroll-y")).toBe("900");
    expect(thumbOf(root, "vertical").getAttribute("aria-valuenow")).toBe("900");
    view.unmount();
  });

  it("scrolls to a clamped offset through the controller", async () => {
    const scroll = createScrollAreaController();
    const view = render(<ScrollArea controller={scroll} label="Log" />);
    const root = view.container.firstElementChild as HTMLElement;
    const viewport = viewportOf(root);
    box(viewport, { client: 400, content: 1600 });
    act(() => {
      scroll.sync();
    });

    act(() => {
      scroll.scrollTo({ y: 5000 });
    });
    expect(viewport.scrollTop).toBe(1200);
    await act(frame);
    expect(scroll.position()).toEqual({ x: 0, y: 1200 });
    expect(root.getAttribute("data-scroll-y")).toBe("1200");

    act(() => {
      scroll.scrollToEnd();
    });
    expect(viewport.scrollTop).toBe(1200);
    view.unmount();
  });

  it("renders an id on the viewport, generated or from the host", () => {
    const view = render(<ScrollArea label="Log" id="notes" />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(viewportOf(root).getAttribute("id")).toBe("notes");
    expect(thumbOf(root, "vertical").getAttribute("aria-controls")).toBe("notes");
    view.unmount();

    const generated = render(<ScrollArea label="Log" />);
    const generatedRoot = generated.container.firstElementChild as HTMLElement;
    const id = viewportOf(generatedRoot).getAttribute("id");
    expect(id).toContain("bevelo-scroll-area-");
    expect(thumbOf(generatedRoot, "vertical").getAttribute("aria-controls")).toBe(id);
    generated.unmount();
  });

  it("renders the both-orientation corner", () => {
    const view = render(<ScrollArea orientation="both" label="Canvas" />);
    expect(view.container.querySelector("[data-part=corner]")).not.toBeNull();
    view.unmount();

    const single = render(<ScrollArea label="Log" />);
    expect(single.container.querySelector("[data-part=corner]")).toBeNull();
    single.unmount();
  });

  it("places parts the host wrapped in its own components", () => {
    function MyViewport() {
      return (
        <ScrollAreaViewport>
          <ScrollAreaContent>
            <p>Line</p>
          </ScrollAreaContent>
        </ScrollAreaViewport>
      );
    }
    function MyBar() {
      return (
        <ScrollAreaScrollbar orientation="vertical">
          <ScrollAreaThumb />
        </ScrollAreaScrollbar>
      );
    }
    const view = render(
      <ScrollArea label="Log">
        <MyViewport />
        <MyBar />
      </ScrollArea>,
    );
    const viewports = view.container.querySelectorAll("[data-viewport]");
    expect(viewports).toHaveLength(1);
    expect(viewports[0]?.querySelectorAll("[data-viewport]")).toHaveLength(0);
    expect(viewports[0]?.textContent).toBe("Line");
    expect(view.container.querySelectorAll("[data-thumb]")).toHaveLength(1);
    view.unmount();
  });
});

describe("ScrollArea server render", () => {
  it("renders the region, the viewport and hidden bars with no measurement", () => {
    const html = renderToStaticMarkup(
      <ScrollArea label="Log">
        <p data-slot="row">Rows</p>
      </ScrollArea>,
    );
    expect(html).toContain('role="region"');
    expect(html).toContain('data-slot="scroll-area"');
    expect(html).toContain("data-viewport");
    // Nothing has been measured on a server, so both bars are hidden.
    expect(html).toContain("hidden");
    expect(html).toContain("Rows");
    expect(html).toContain('data-slot="scroll-area-viewport"');
  });

  it("hands the viewport the host's id", () => {
    const html = renderToStaticMarkup(<ScrollArea label="Log" id="notes" />);
    expect(html).toContain('id="notes"');
    expect(html).toContain('aria-controls="notes"');
  });
});
