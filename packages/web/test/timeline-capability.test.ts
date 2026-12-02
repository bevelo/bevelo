// What <bevelo-timeline> offers beyond the primitive's options: feed marking,
// the `focus` controller on its `api`, and slotted event titles.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import "../src/elements";

const items = [
  { id: "ordered", title: "Ordered", status: "complete" as const },
  { id: "shipped", title: "Shipped", status: "active" as const },
];

afterEach(() => {
  document.body.innerHTML = "";
});

function place(configure: (element: HTMLElementTagNameMap["bevelo-timeline"]) => void = () => {}) {
  const element = document.createElement("bevelo-timeline");
  element.items = items;
  configure(element);
  document.body.append(element);
  flush();
  return element;
}

describe("web timeline capabilities", () => {
  it("capability(timeline.feed) marks the list as a feed and reports busy updates", () => {
    const element = place((el) => {
      el.feed = true;
      el.busy = true;
    });
    const root = element.querySelector('[data-slot="timeline"]')!;
    expect(root.getAttribute("role")).toBe("feed");
    expect(root.getAttribute("aria-busy")).toBe("true");
    element.busy = false;
    flush();
    expect(root.getAttribute("aria-busy")).toBe("false");
  });

  it("capability(timeline.controller) focuses an event by position or id through the element's api", () => {
    const element = place();
    const rows = element.querySelectorAll('[data-slot="timeline-item"]');
    element.api.focus(1);
    expect(document.activeElement).toBe(rows[1]);
    element.api.focus("ordered");
    expect(document.activeElement).toBe(rows[0]);
  });

  it("capability(timeline.parts) places slot=title-<id> children in that event's title", () => {
    const mark = document.createElement("strong");
    mark.slot = "title-shipped";
    mark.textContent = "Out";
    const element = place((el) => el.append(mark));
    const rows = element.querySelectorAll<HTMLElement>('[data-slot="timeline-item"]');
    expect(rows[1]!.getAttribute("data-status")).toBe("active");
    expect(rows[1]!.querySelector('[data-part="title"] strong')).toBe(mark);
  });
});
