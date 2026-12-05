// The scroll area's markup and controller. Its scrolling, scrollbars and
// sticking to the end need layout, so the browser specs cover them.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaCorner,
  ScrollAreaScrollbar,
  ScrollAreaScrollToEnd,
  ScrollAreaThumb,
  ScrollAreaViewport,
  createScrollAreaController,
} from "../src/scroll-area";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  document.body.innerHTML = "";
});

function Area(props: { readonly controller?: ReturnType<typeof createScrollAreaController>; readonly stickToEnd?: boolean }): ReactNode {
  return (
    <ScrollArea className="area" controller={props.controller} stickToEnd={props.stickToEnd}>
      <ScrollAreaViewport role="region" aria-label="Notes">
        <ScrollAreaContent>
          <p>One</p>
        </ScrollAreaContent>
      </ScrollAreaViewport>
      <ScrollAreaScrollbar>
        <ScrollAreaThumb />
      </ScrollAreaScrollbar>
      <ScrollAreaScrollbar orientation="horizontal">
        <ScrollAreaThumb />
      </ScrollAreaScrollbar>
      <ScrollAreaCorner />
      <ScrollAreaScrollToEnd>Jump to latest</ScrollAreaScrollToEnd>
    </ScrollArea>
  );
}

describe("ScrollArea", () => {
  it("renders the viewport as the scroller and hides the scrollbars from assistive technology", () => {
    const markup = renderToStaticMarkup(<Area />);
    const host = document.createElement("div");
    host.innerHTML = markup;
    const root = host.querySelector<HTMLElement>('[data-slot="scroll-area"]')!;
    expect(root.className).toBe("area");
    expect(root.getAttribute("style")).toContain("position:relative");
    const viewport = root.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    expect(viewport.getAttribute("role")).toBe("region");
    expect(viewport.getAttribute("style")).toContain("overflow:auto");
    // Until the scrollbars are counted, custom ones are assumed, so native ones never flash.
    expect(viewport.getAttribute("style")).toContain("scrollbar-width:none");
    const bars = root.querySelectorAll('[data-slot="scroll-area-scrollbar"]');
    expect([...bars].map((bar) => bar.getAttribute("data-orientation"))).toEqual(["vertical", "horizontal"]);
    expect([...bars].every((bar) => bar.getAttribute("aria-hidden") === "true")).toBe(true);
    expect(root.querySelector('[data-slot="scroll-area-corner"]')?.getAttribute("aria-hidden")).toBe("true");
    const jump = root.querySelector('[data-slot="scroll-area-scroll-to-end"]')!;
    expect(jump.tagName).toBe("BUTTON");
    expect(jump.hasAttribute("inert")).toBe(true);
  });

  it("starts sticking to the end with stickToEnd, and its controller reads it", () => {
    const controller = createScrollAreaController();
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    act(() => root.render(<Area controller={controller} stickToEnd />));
    expect(container.querySelector('[data-slot="scroll-area"]')?.hasAttribute("data-sticking")).toBe(true);
    expect(controller.isSticking()).toBe(true);
    expect(controller.isAtStart()).toBe(true);
    act(() => root.unmount());
  });
});
