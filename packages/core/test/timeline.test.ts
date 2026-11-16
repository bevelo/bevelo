import { afterEach, describe, expect, it } from "vite-plus/test";
import { isISOTime, timeline } from "../src/components/timeline";
import type { TimelineItem } from "../src/components/timeline";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof timeline>[0] = {}) {
  const instance = timeline(options);
  document.body.append(instance.element);
  return instance;
}

const items = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>("li"),
];
const part = (root: Element, itemIndex: number, name: string): HTMLElement | null =>
  items(root)[itemIndex]?.querySelector<HTMLElement>(`[data-part='${name}']`) ?? null;

const shipped: TimelineItem[] = [
  { id: "a", title: "Ordered", time: "2024-01-02T09:30:00Z", status: "complete" },
  {
    id: "b",
    title: "Shipped",
    description: "Left the warehouse",
    time: "2024-01-03",
    status: "active",
  },
  { id: "c", title: "Delivered", status: "pending" },
];

describe("isISOTime", () => {
  it("accepts the ISO forms a timeline can write to datetime", () => {
    expect(isISOTime("2024-01-02")).toBe(true);
    expect(isISOTime("2024-01-02T09:30")).toBe(true);
    expect(isISOTime("2024-01-02T09:30:00Z")).toBe(true);
    expect(isISOTime("2024-01-02T09:30:00+08:00")).toBe(true);
    expect(isISOTime("09:30")).toBe(true);
    expect(isISOTime("09:30:15")).toBe(true);
  });

  it("rejects display text and impossible dates", () => {
    expect(isISOTime("Yesterday")).toBe(false);
    expect(isISOTime("")).toBe(false);
    expect(isISOTime("2024-13-45")).toBe(false);
    expect(isISOTime("2 Jan 2024")).toBe(false);
  });
});

describe("timeline", () => {
  it("renders a labelled ordered list with no items by default", () => {
    const instance = mount();
    const root = instance.element;
    expect(root.tagName).toBe("OL");
    expect(root.getAttribute("aria-label")).toBe("Timeline");
    expect(root.getAttribute("data-orientation")).toBe("vertical");
    expect(items(root)).toHaveLength(0);
    expect(instance.api.count).toBe(0);
  });

  it("renders one list item per event, in order", () => {
    const instance = mount({ items: shipped });
    expect(items(instance.element)).toHaveLength(3);
    expect(items(instance.element).map((item) => item.getAttribute("data-id"))).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(instance.api.count).toBe(3);
  });

  it("renders the title of every event", () => {
    const instance = mount({ items: shipped });
    expect(part(instance.element, 0, "title")?.textContent).toBe("Ordered");
    expect(part(instance.element, 1, "title")?.textContent).toBe("Shipped");
    expect(part(instance.element, 2, "title")?.textContent).toBe("Delivered");
  });

  it("renders a description only when there is one", () => {
    const instance = mount({ items: shipped });
    expect(part(instance.element, 1, "description")?.textContent).toBe("Left the warehouse");
    expect(part(instance.element, 0, "description")).toBeNull();
  });

  it("writes an ISO time into datetime as well as text", () => {
    const instance = mount({ items: shipped });
    const time = part(instance.element, 0, "time");
    expect(time?.tagName).toBe("TIME");
    expect(time?.getAttribute("datetime")).toBe("2024-01-02T09:30:00Z");
    expect(time?.textContent).toBe("2024-01-02T09:30:00Z");
  });

  it("writes a date-only ISO time into datetime", () => {
    const instance = mount({ items: shipped });
    expect(part(instance.element, 1, "time")?.getAttribute("datetime")).toBe("2024-01-03");
  });

  it("keeps display text out of datetime", () => {
    const instance = mount({ items: [{ id: "a", title: "Ordered", time: "Yesterday" }] });
    const time = part(instance.element, 0, "time");
    expect(time?.textContent).toBe("Yesterday");
    expect(time?.hasAttribute("datetime")).toBe(false);
  });

  it("omits the time element when there is no time", () => {
    const instance = mount({ items: shipped });
    expect(part(instance.element, 2, "time")).toBeNull();
  });

  it("renders icons in a decorative slot", () => {
    const instance = mount({
      items: [
        {
          id: "a",
          title: "Ordered",
          icon: [{ tag: "svg", attrs: { "data-icon": "box" } }],
        },
      ],
    });
    const icon = part(instance.element, 0, "icon");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.querySelector("[data-icon='box']")).not.toBeNull();
  });

  it("always renders the marker, with the host icon inside it when there is one", () => {
    const instance = mount({ items: shipped });
    // The marker is the timeline's dot/rail structure, not the host's icon: it
    // exists on every item, and the icon slot is the content it holds.
    const marker = part(instance.element, 0, "icon");
    expect(marker).not.toBeNull();
    expect(marker?.getAttribute("data-slot")).toBe("timeline-marker");
    expect(marker?.getAttribute("aria-hidden")).toBe("true");
    expect(marker?.childElementCount).toBe(0);
  });

  it("defaults the status to pending and reports each status", () => {
    const instance = mount({ items: shipped });
    expect(items(instance.element).map((item) => item.getAttribute("data-status"))).toEqual([
      "complete",
      "active",
      "pending",
    ]);
    expect(part(instance.element, 0, "status")?.textContent).toBe("complete");
  });

  it("states the status as text, not colour alone", () => {
    const instance = mount({
      items: [
        { id: "a", title: "Ordered", status: "complete" },
        { id: "b", title: "Shipped", status: "active" },
        { id: "c", title: "Delivered", status: "pending" },
        { id: "d", title: "Returned", status: "error" },
      ],
    });
    const texts = items(instance.element).map((item) => item.textContent ?? "");
    expect(texts[0]).toContain("complete");
    expect(texts[1]).toContain("active");
    expect(texts[2]).toContain("pending");
    expect(texts[3]).toContain("error");
  });

  it("is horizontal when asked, and stays a list", () => {
    const instance = mount({ items: shipped, orientation: "horizontal" });
    expect(instance.element.getAttribute("data-orientation")).toBe("horizontal");
    expect(instance.element.tagName).toBe("OL");
    expect(items(instance.element).every((item) => item.tagName === "LI")).toBe(true);
  });

  it("takes its accessible name from the label, or none at all", () => {
    expect(mount({ label: "Delivery" }).element.getAttribute("aria-label")).toBe("Delivery");
    expect(mount({ label: "" }).element.hasAttribute("aria-label")).toBe(false);
  });

  it("has no interaction of its own", () => {
    const instance = mount({ items: shipped });
    expect(instance.element.querySelector("[tabindex]")).toBeNull();
    expect(instance.element.querySelector("button")).toBeNull();
  });

  it("re-renders when the items change, keeping the rows that stay", () => {
    const instance = mount({ items: shipped });
    const shippedRow = items(instance.element)[1];
    instance.update({
      items: [
        { id: "c", title: "Delivered", status: "pending" },
        { id: "b", title: "Shipped", status: "active" },
      ],
    });
    settle();
    const rendered = items(instance.element);
    expect(rendered).toHaveLength(2);
    expect(rendered[0]?.getAttribute("data-id")).toBe("c");
    // Keyed rows move instead of being rebuilt, so the row that stayed keeps
    // its DOM identity (and anything the host attached to it).
    expect(rendered[1]).toBe(shippedRow);
  });
});