// The compound Timeline and Meter. The timeline is an ordered list of items the
// host composes, announced as a feed when asked, with a controller that focuses
// a row. The meter composes a label, a track, an indicator sized to the value
// and a value text.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Meter, MeterIndicator, MeterLabel, MeterTrack, MeterValue } from "../src/meter";
import {
  Timeline,
  TimelineConnector,
  TimelineDescription,
  TimelineItem,
  TimelineMarker,
  TimelineStatus,
  TimelineTime,
  TimelineTitle,
  createTimelineController,
} from "../src/timeline";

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

describe("compound Timeline", () => {
  function Events(props: Record<string, unknown>) {
    return (
      <Timeline {...props}>
        {["Created", "Reviewed", "Shipped"].map((title, index) => (
          <TimelineItem key={title} value={title.toLowerCase()} status={index === 2 ? "current" : "complete"}>
            <TimelineMarker />
            <TimelineConnector />
            <TimelineTitle>{title}</TimelineTitle>
            <TimelineStatus>{index === 2 ? "Now" : "Done"}</TimelineStatus>
            <TimelineTime dateTime="2026-11-02">Nov 2</TimelineTime>
            <TimelineDescription>Step {index + 1}</TimelineDescription>
          </TimelineItem>
        ))}
      </Timeline>
    );
  }

  it("renders an ordered list of items with their parts", () => {
    const view = render(<Events label="History" orientation="horizontal" />);
    const list = view.container.querySelector("ol") as HTMLOListElement;
    expect(list.getAttribute("aria-label")).toBe("History");
    expect(list.getAttribute("data-orientation")).toBe("horizontal");
    expect(list.hasAttribute("role")).toBe(false);
    const items = [...list.querySelectorAll<HTMLElement>('[data-slot="timeline-item"]')];
    expect(items.map((el) => el.dataset.value)).toEqual(["created", "reviewed", "shipped"]);
    expect(items[2]?.dataset.status).toBe("current");
    expect(items[0]?.querySelector('[data-slot="timeline-connector"]')?.getAttribute("aria-hidden")).toBe("true");
    expect(items[0]?.querySelector("time")?.getAttribute("datetime")).toBe("2026-11-02");
    expect(items[1]?.querySelector('[data-slot="timeline-description"]')?.textContent).toBe("Step 2");
    expect(items[2]?.querySelector('[data-slot="timeline-status"]')?.textContent).toBe("Now");
  });

  it("announces itself as a busy feed", () => {
    const view = render(<Events feed busy aria-label="Activity" />);
    const list = view.container.querySelector('[data-slot="timeline"]') as HTMLElement;
    expect(list.tagName).toBe("DIV");
    expect(list.getAttribute("role")).toBe("feed");
    expect(list.getAttribute("aria-busy")).toBe("true");
    expect(list.getAttribute("aria-label")).toBe("Activity");
    view.rerender(<Events feed busy={false} />);
    expect(list.getAttribute("aria-busy")).toBe("false");
  });

  it("announces the data timeline as a busy feed too", () => {
    const view = render(<Timeline feed busy items={[{ id: "a", title: "First" }]} />);
    const list = view.container.querySelector("ol") as HTMLOListElement;
    expect(list.getAttribute("role")).toBe("feed");
    expect(list.getAttribute("aria-busy")).toBe("true");
    view.rerender(<Timeline feed busy={false} items={[{ id: "a", title: "First" }]} />);
    expect(list.getAttribute("aria-busy")).toBe("false");
  });

  it("focuses a row by index or value through its controller", () => {
    const controller = createTimelineController();
    const view = render(<Events controller={controller} />);
    act(() => controller.focus(1));
    expect(document.activeElement?.getAttribute("data-value")).toBe("reviewed");
    act(() => controller.focus("shipped"));
    expect(document.activeElement?.getAttribute("data-value")).toBe("shipped");
    act(() => controller.focus("missing"));
    expect(document.activeElement?.getAttribute("data-value")).toBe("shipped");
    expect(view.container.querySelectorAll("li").length).toBe(3);
  });

  it("focuses a row of the data timeline", () => {
    const controller = createTimelineController();
    render(
      <Timeline
        controller={controller}
        items={[
          { id: "a", title: "First" },
          { id: "b", title: "Second" },
        ]}
      />,
    );
    act(() => controller.focus(1));
    expect(document.activeElement?.textContent).toContain("Second");
  });
});

describe("compound Meter", () => {
  it("renders its parts with the value, the percent width and the text", () => {
    const view = render(
      <Meter value={30} min={0} max={200} label="Storage" data-tone aria-describedby="hint">
        <MeterLabel>Storage</MeterLabel>
        <MeterTrack>
          <MeterIndicator style={{ background: "red" }} />
        </MeterTrack>
        <MeterValue />
        <MeterValue>{(state) => `${state.percent}%`}</MeterValue>
      </Meter>,
    );
    const root = view.container.querySelector('[role="meter"]') as HTMLElement;
    expect(root.getAttribute("aria-valuenow")).toBe("30");
    expect(root.getAttribute("aria-valuemax")).toBe("200");
    expect(root.hasAttribute("data-tone")).toBe(true);
    expect(root.getAttribute("aria-describedby")).toBe("hint");
    const bar = view.container.querySelector<HTMLElement>('[data-part="bar"], [data-slot="meter-bar"]') as HTMLElement;
    expect(bar.style.width).toBe("15%");
    expect(bar.style.background).toBe("red");
    const values = view.container.querySelectorAll('[data-part="value"]');
    expect(values[0]?.textContent).toBe("15%");
    expect(values[1]?.textContent).toBe("15%");
    expect(view.container.querySelector('[data-slot="meter-label"]')?.textContent).toBe("Storage");
  });

  it("shows the composed label and the percent text by default, as the label example does", () => {
    const view = render(
      <Meter value={42}>
        <MeterLabel>Battery</MeterLabel>
        <MeterValue />
        <MeterTrack>
          <MeterIndicator />
        </MeterTrack>
      </Meter>,
    );
    expect(view.container.querySelector('[data-slot="meter-label"]')?.textContent).toBe("Battery");
    expect(view.container.querySelector('[data-part="value"]')?.textContent).toBe("42%");
  });

  it("shows a host value text and hides the label when asked", () => {
    const view = render(
      <Meter value={3} max={4} valueText="3 of 4" showLabel={false}>
        <MeterLabel>Steps</MeterLabel>
        <MeterValue />
      </Meter>,
    );
    expect(view.container.querySelector('[data-slot="meter-label"]')).toBeNull();
    expect(view.container.querySelector('[data-part="value"]')?.textContent).toBe("3 of 4");
  });

  it("is named by its composed label", () => {
    const view = render(
      <Meter value={42}>
        <MeterLabel>Battery</MeterLabel>
        <MeterTrack>
          <MeterIndicator />
        </MeterTrack>
      </Meter>,
    );
    const root = view.container.querySelector('[role="meter"]') as HTMLElement;
    const labelId = root.getAttribute("aria-labelledby");
    expect(labelId).toBeTruthy();
    expect(document.getElementById(labelId as string)?.textContent).toBe("Battery");
  });

  it("does not point aria-labelledby at a hidden label", () => {
    const view = render(
      <Meter value={3} max={4} label="Steps" showLabel={false}>
        <MeterLabel>Steps</MeterLabel>
        <MeterValue />
      </Meter>,
    );
    const root = view.container.querySelector('[role="meter"]') as HTMLElement;
    expect(root.hasAttribute("aria-labelledby")).toBe(false);
    expect(root.getAttribute("aria-label")).toBe("Steps");
  });

  it("renders standalone parts outside a meter", () => {
    const view = render(
      <div>
        <MeterLabel>L</MeterLabel>
        <MeterTrack render={(props) => <section {...(props as object)} />} />
        <MeterIndicator />
        <MeterValue>{() => "never"}</MeterValue>
      </div>,
    );
    expect(view.container.querySelector("section")?.getAttribute("data-part")).toBe("track");
    expect(view.container.querySelector('[data-part="value"]')?.textContent).toBe("");
  });
});
