// What the Solid scroll area offers beyond the primitive's options: the
// visibility type hook and the controller with the edge answers.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { ScrollArea, createScrollAreaController } from "../src/scroll-area";

let dispose: (() => void) | undefined;

function view(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

describe("solid scroll area capabilities", () => {
  it("capability(scroll-area.type) publishes the visibility type on the region", () => {
    const host = view(() => <ScrollArea type="hover" dir="rtl">Content</ScrollArea>);
    const root = host.querySelector('[data-slot="scroll-area"]')!;
    expect(root.getAttribute("data-type")).toBe("hover");
    expect(root.getAttribute("dir")).toBe("rtl");
  });

  it("capability(scroll-area.controller) answers the edges and scrolls home through the controller", () => {
    const controller = createScrollAreaController();
    const host = view(() => <ScrollArea controller={controller}>Content</ScrollArea>);
    const viewport = host.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    expect(controller.isAtStart()).toBe(true);
    expect(controller.isAtEnd()).toBe(true);
    viewport.scrollTop = 40;
    controller.scrollToStart();
    expect(viewport.scrollTop).toBe(0);
  });
});
