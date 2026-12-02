// The scroll area on Solid's headless path: the primitive owns the geometry and
// the scheduler frame; Solid owns every element. These tests pin the markup and
// the viewport seam (the ref that hands the primitive its element).

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import type { Child } from "@bevelo/core";
import { ScrollArea } from "../src/scroll-area";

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

describe("Solid ScrollArea", () => {
  it("renders a named region, a viewport, both bars and their thumbs", () => {
    const rendered = renderView(() => (
      <ScrollArea label="Activity">
        <p data-slot="row">One</p>
      </ScrollArea>
    ));
    const root = rendered.firstElementChild as HTMLElement;
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("role")).toBe("region");
    expect(root.getAttribute("data-slot")).toBe("scroll-area");
    expect(root.getAttribute("aria-label")).toBe("Activity");
    expect(root.getAttribute("data-orientation")).toBe("vertical");
    expect(root.getAttribute("style")).toContain("position: relative");

    const viewport = viewportOf(root);
    expect(viewport.getAttribute("style")).toContain("overflow-y: auto");
    expect(viewport.querySelector("[data-content] [data-slot=row]")?.textContent).toBe("One");
    expect(
      root.querySelector('[data-scrollbar][data-axis="vertical"]')?.hasAttribute("hidden"),
    ).toBe(true);
    expect(thumbOf(root, "vertical").getAttribute("role")).toBe("scrollbar");
  });

  it("describes the scroll from a frame after a scroll event", async () => {
    const onScroll = vi.fn();
    const rendered = renderView(() => <ScrollArea label="Log" onScroll={onScroll} />);
    const root = rendered.firstElementChild as HTMLElement;
    const viewport = viewportOf(root);
    box(viewport, { client: 400, content: 1600 });

    viewport.scrollTop = 600;
    viewport.dispatchEvent(new Event("scroll"));
    expect(onScroll).not.toHaveBeenCalled();

    await frame();
    expect(onScroll).toHaveBeenCalledTimes(1);
    expect(onScroll).toHaveBeenCalledWith({ x: 0, y: 600 });
    expect(root.getAttribute("data-scroll-y")).toBe("600");
    expect(root.getAttribute("tabindex")).toBe("0");
    expect(thumbOf(root, "vertical").getAttribute("aria-valuemax")).toBe("1200");
    expect(thumbOf(root, "vertical").getAttribute("style")).toContain("height: 25%");
  });

  it("coalesces a burst of scroll events into one report", async () => {
    const onScroll = vi.fn();
    const rendered = renderView(() => <ScrollArea label="Log" onScroll={onScroll} />);
    const root = rendered.firstElementChild as HTMLElement;
    const viewport = viewportOf(root);
    box(viewport, { client: 400, content: 1600 });

    viewport.scrollTop = 120;
    viewport.dispatchEvent(new Event("scroll"));
    viewport.scrollTop = 640;
    viewport.dispatchEvent(new Event("scroll"));
    viewport.scrollTop = 900;
    viewport.dispatchEvent(new Event("scroll"));
    await frame();
    expect(onScroll).toHaveBeenCalledTimes(1);
    expect(onScroll).toHaveBeenCalledWith({ x: 0, y: 900 });
  });

  it("renders a description list in the content wrapper", () => {
    const rows: readonly Child[] = [{ tag: "p", attrs: { "data-slot": "row" }, children: ["Row"] }];
    const rendered = renderView(() => <ScrollArea label="Rows" children={rows} />);
    const root = rendered.firstElementChild as HTMLElement;
    expect(viewportOf(root).querySelector("[data-content] [data-slot=row]")?.textContent).toBe(
      "Row",
    );
  });

  it("renders an id on the viewport, generated or from the host", () => {
    const host = renderView(() => <ScrollArea label="Log" id="notes" />);
    const hostRoot = host.firstElementChild as HTMLElement;
    expect(viewportOf(hostRoot).getAttribute("id")).toBe("notes");
    expect(thumbOf(hostRoot, "vertical").getAttribute("aria-controls")).toBe("notes");
    dispose?.();

    const generated = renderView(() => <ScrollArea label="Log" />);
    const generatedRoot = generated.firstElementChild as HTMLElement;
    const id = viewportOf(generatedRoot).getAttribute("id");
    expect(id).toContain("bevelo-scroll-area-");
    expect(thumbOf(generatedRoot, "vertical").getAttribute("aria-controls")).toBe(id);
  });

  it("follows a changed orientation reactively", () => {
    const [orientation, setOrientation] = createSignal<"vertical" | "both">("vertical");
    const rendered = renderView(() => (
      <ScrollArea label="Canvas" orientation={orientation()} />
    ));
    const root = rendered.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-orientation")).toBe("vertical");
    expect(root.querySelector("[data-part=corner]")).toBeNull();

    setOrientation("both");
    expect(root.getAttribute("data-orientation")).toBe("both");
    expect(root.querySelector("[data-part=corner]")).not.toBeNull();
  });
});
