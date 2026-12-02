// What the Solid timeline offers beyond the primitive's options: feed marking,
// the focus controller and the composition parts.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { TimelineItem } from "@bevelo/core";
import { Timeline, createTimelineController } from "../src/timeline";
import { TimelineItemPart, TimelineRootPart, TimelineTitlePart } from "../src/timeline-parts";

const items: TimelineItem[] = [
  { id: "ordered", title: "Ordered", status: "complete" },
  { id: "shipped", title: "Shipped", status: "active" },
];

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

describe("solid timeline capabilities", () => {
  it("capability(timeline.feed) marks the list as a feed and reports busy updates", () => {
    const host = view(() => <Timeline items={items} feed busy />);
    const root = host.querySelector('[data-slot="timeline"]')!;
    expect(root.getAttribute("role")).toBe("feed");
    expect(root.getAttribute("aria-busy")).toBe("true");
  });

  it("capability(timeline.controller) focuses an event by position or id through the controller", () => {
    const controller = createTimelineController();
    const host = view(() => <Timeline items={items} controller={controller} />);
    const rows = host.querySelectorAll('[data-slot="timeline-item"]');
    controller.focus(1);
    expect(document.activeElement).toBe(rows[1]);
    controller.focus("ordered");
    expect(document.activeElement).toBe(rows[0]);
  });

  it("capability(timeline.parts) composes host-placed events that keep the status contract", () => {
    const host = view(() => (
      <TimelineRootPart items={items}>
        <TimelineItemPart index={1}>
          <TimelineTitlePart index={1}>
            <strong>Out</strong>
          </TimelineTitlePart>
        </TimelineItemPart>
      </TimelineRootPart>
    ));
    const row = host.querySelector<HTMLElement>('[data-slot="timeline-item"]')!;
    expect(row.getAttribute("data-status")).toBe("active");
    expect(row.querySelector('[data-part="title"] strong')?.textContent).toBe("Out");
  });
});
