// The compound Resizable: panels and handles the host composes. Sizes come
// from the panels' props, the separator moves with the keyboard and reports
// the new layout, and the controller resizes, collapses and expands panels.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Resizable, ResizableHandle, ResizablePanel, createResizableController, resizableStorageKey } from "../src/resizable";

let unmount: (() => void) | undefined;

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => act(() => root.unmount());
  return { container, rerender: (next: ReactNode) => act(() => root.render(next)) };
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

function press(target: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

/** The key coming up, which completes the change it made. */
function release(target: Element, key: string): void {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
  });
}

const sizes = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('[data-slot="resizable-panel"]')].map((el) => Number(el.dataset.size));
const separator = (root: ParentNode, index = 0) => root.querySelectorAll<HTMLElement>('[role="separator"]')[index] as HTMLElement;

function Layout(props: Record<string, unknown>) {
  return (
    <Resizable label="Layout" {...props}>
      <ResizablePanel id="nav" defaultSize="30%" minSize={10} maxSize="60">
        {({ size, collapsed }) => (collapsed ? "closed" : `nav ${Math.round(size)}`)}
      </ResizablePanel>
      <ResizableHandle aria-label="Resize nav">{({ dragging }) => (dragging ? "drag" : "||")}</ResizableHandle>
      <ResizablePanel id="main">Main</ResizablePanel>
    </Resizable>
  );
}

describe("compound Resizable", () => {
  it("sizes panels from their props and exposes the separator range", () => {
    const view = render(<Layout />);
    const group = view.container.querySelector('[data-slot="resizable"]') as HTMLElement;
    expect(group.getAttribute("role")).toBe("group");
    expect(group.getAttribute("aria-label")).toBe("Layout");
    expect(sizes(view.container)).toEqual([30, 70]);
    const handle = separator(view.container);
    expect(handle.getAttribute("aria-valuenow")).toBe("30");
    expect(handle.getAttribute("aria-valuemin")).toBe("10");
    expect(handle.getAttribute("aria-label")).toBe("Resize nav");
    expect(handle.textContent).toBe("||");
    expect(view.container.textContent).toContain("nav 30");
  });

  it("splits the remaining space between panels without a size", () => {
    const view = render(
      <Resizable>
        <ResizablePanel defaultSize={40}>A</ResizablePanel>
        <ResizableHandle />
        <ResizablePanel>B</ResizablePanel>
        <ResizableHandle />
        <ResizablePanel>C</ResizablePanel>
      </Resizable>,
    );
    expect(sizes(view.container)).toEqual([40, 30, 30]);
  });

  it("moves the separator with the arrow keys and reports the layout", () => {
    const onResize = vi.fn();
    const onLayoutChange = vi.fn((_layout: number[], _details: { reason: string }) => {});
    const onLayoutCommit = vi.fn((_layout: number[]) => {});
    const view = render(<Layout onResize={onResize} onLayoutChange={onLayoutChange} onLayoutCommit={onLayoutCommit} />);
    const right = press(separator(view.container), "ArrowRight");
    expect(right.defaultPrevented).toBe(true);
    const [first] = sizes(view.container);
    expect(first).toBeGreaterThan(30);
    expect(onResize).toHaveBeenCalled();
    expect(onLayoutChange).toHaveBeenLastCalledWith(
      sizes(view.container),
      expect.objectContaining({ reason: "step-key" }),
    );
    expect(onLayoutCommit).not.toHaveBeenCalled();
    release(separator(view.container), "ArrowRight");
    expect(onLayoutCommit).toHaveBeenLastCalledWith(
      sizes(view.container),
      expect.objectContaining({ reason: "step-key" }),
    );
    // Home takes a panel that cannot collapse to its minimum; End to its largest.
    press(separator(view.container), "Home");
    expect(sizes(view.container)[0]).toBe(10);
    press(separator(view.container), "End");
    expect(sizes(view.container)[0]).toBe(60);
  });

  it("refuses keyboard moves when disabled", () => {
    const onResize = vi.fn();
    const view = render(<Layout disabled onResize={onResize} />);
    press(separator(view.container), "ArrowRight");
    expect(onResize).not.toHaveBeenCalled();
    expect(sizes(view.container)).toEqual([30, 70]);
  });

  it("resizes, collapses and expands panels through its controller", () => {
    const controller = createResizableController();
    const view = render(<Layout controller={controller} />);
    expect(controller.sizes()).toEqual([30, 70]);
    act(() => controller.resize([50, 50]));
    expect(controller.getLayout()).toEqual([50, 50]);
    act(() => controller.resize("nav", "40%"));
    expect(controller.sizes()).toEqual([40, 60]);
    act(() => controller.resize("main", 70));
    expect(controller.sizes()).toEqual([30, 70]);
    act(() => controller.resize("missing", 10));
    expect(controller.sizes()).toEqual([30, 70]);
    // "nav" cannot collapse, so it keeps its size.
    act(() => controller.collapse("nav"));
    expect(controller.sizes()).toEqual([30, 70]);
    expect(controller.isCollapsed("nav")).toBe(false);
    act(() => controller.collapse("missing"));
    act(() => controller.expand("missing"));
    expect(view.container.querySelectorAll('[data-slot="resizable-panel"]').length).toBe(2);
  });

  it("collapses a collapsible panel and expands it back to its default size", () => {
    const controller = createResizableController();
    const view = render(
      <Resizable controller={controller}>
        <ResizablePanel id="a" defaultSize={25} minSize={10} collapsible>
          {({ collapsed }) => (collapsed ? "closed" : "open")}
        </ResizablePanel>
        <ResizableHandle />
        <ResizablePanel id="b">B</ResizablePanel>
        <ResizableHandle />
        <ResizablePanel id="c">C</ResizablePanel>
      </Resizable>,
    );
    act(() => controller.collapse("a"));
    expect(controller.isCollapsed("a")).toBe(true);
    expect(view.container.textContent).toContain("closed");
    expect(controller.sizes().reduce((sum, size) => sum + size, 0)).toBeCloseTo(100);
    act(() => controller.expand("a"));
    expect(controller.isCollapsed("a")).toBe(false);
    expect(controller.sizes()[0]).toBe(25);
    // A panel that cannot collapse keeps its size.
    act(() => controller.collapse("c"));
    expect(controller.isCollapsed("c")).toBe(false);
  });

  it("names the storage key for a group id", () => {
    expect(resizableStorageKey("editor")).toBe("bevelo:resizable:editor");
  });

  it("lays panels out vertically", () => {
    const view = render(<Layout direction="vertical" />);
    const group = view.container.querySelector('[data-slot="resizable"]') as HTMLElement;
    expect(group.getAttribute("data-direction")).toBe("vertical");
    expect(separator(view.container).getAttribute("aria-orientation")).toBe("horizontal");
  });
});
