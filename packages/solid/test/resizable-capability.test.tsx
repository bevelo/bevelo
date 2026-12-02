// What the Solid resizable group offers beyond the primitive's options: the
// layout controller, the layout callbacks and the composition parts.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Resizable, createResizableController } from "../src/resizable";
import { ResizableHandlePart, ResizablePanelPart, ResizableRootPart } from "../src/resizable-parts";

const panels = [
  { id: "nav", defaultSize: 30 },
  { id: "main", defaultSize: 70 },
];

let dispose: (() => void) | undefined;

function view(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

const press = (element: Element, key: string): void => {
  element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
};

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

describe("solid resizable capabilities", () => {
  it("capability(resizable.controller) resizes by id, collapses and expands through the controller", () => {
    const controller = createResizableController();
    const host = view(() => <Resizable panels={panels} label="Layout" controller={controller} />);
    expect(controller.getLayout()).toEqual([30, 70]);
    controller.resize("nav", 40);
    expect(controller.sizes()).toEqual([40, 60]);
    controller.collapse("nav");
    expect(controller.isCollapsed("nav")).toBe(true);
    controller.expand("nav");
    expect(controller.sizes()).toEqual([30, 70]);
    expect(host.querySelector('[role="separator"]')?.getAttribute("aria-valuenow")).toBe("30");
  });

  it("capability(resizable.layout) reports a committed layout as onLayoutChange and onLayoutCommit with a reason", () => {
    const changes: unknown[][] = [];
    const commits: unknown[][] = [];
    const resizes: number[][] = [];
    const host = view(() => (
      <Resizable
        panels={panels}
        label="Layout"
        onLayoutChange={(...args) => changes.push(args)}
        onLayoutCommit={(...args) => commits.push(args)}
        onResize={(sizes) => resizes.push(sizes)}
      />
    ));
    press(host.querySelector('[role="separator"]')!, "ArrowRight");
    expect(resizes).toHaveLength(1);
    const layout = resizes[0]!;
    expect(layout[0]).toBeGreaterThan(30);
    expect(changes).toEqual([[layout, { reason: "drag" }]]);
    expect(commits).toEqual([[layout, { reason: "drag" }]]);
  });

  it("capability(resizable.parts) composes host-placed panels and a handle that keep the separator contract", () => {
    const reports: number[][] = [];
    const host = view(() => (
      <ResizableRootPart panels={panels} label="Layout" onResize={(sizes: number[]) => reports.push(sizes)}>
        <ResizablePanelPart index={0}>Navigation</ResizablePanelPart>
        <ResizableHandlePart index={0}>
          <span class="grip" />
        </ResizableHandlePart>
        <ResizablePanelPart index={1}>Main</ResizablePanelPart>
      </ResizableRootPart>
    ));
    const separator = host.querySelector<HTMLElement>('[role="separator"]')!;
    expect(separator.querySelector(".grip")).not.toBeNull();
    expect(separator.getAttribute("aria-valuenow")).toBe("30");
    press(separator, "ArrowRight");
    expect(reports).toHaveLength(1);
    expect(separator.getAttribute("aria-valuenow")).toBe(String(reports[0]![0]));
  });
});
