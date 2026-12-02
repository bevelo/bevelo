// What <bevelo-scroll-area> offers beyond the primitive's options: the edge
// answers and `scrollToStart` on its `api`.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import "../src/elements";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("web scroll area capabilities", () => {
  it("capability(scroll-area.controller) answers the edges and scrolls home through the element's api", () => {
    const element = document.createElement("bevelo-scroll-area");
    element.append("Content");
    document.body.append(element);
    flush();
    const viewport = element.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    expect(element.api.isAtStart()).toBe(true);
    expect(element.api.isAtEnd()).toBe(true);
    viewport.scrollTop = 40;
    element.api.scrollToStart();
    expect(viewport.scrollTop).toBe(0);
    expect(typeof element.api.scrollToEnd).toBe("function");
  });
});
