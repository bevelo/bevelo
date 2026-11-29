// Root part state is the render state adapters share. These components read
// fields that only exist there; machine state alone cannot render them.
import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent, h } from "vue";
import { Calendar } from "../src/calendar";
import { DatePicker } from "../src/date-picker";
import { HoverCard } from "../src/hover-card";
import { Pagination } from "../src/pagination";
import { Popover } from "../src/popover";
import { Rating } from "../src/rating";
import { Select } from "../src/select";
import { Toast } from "../src/toast";

const cleanups: Array<() => void> = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  document.body.innerHTML = "";
});

function mountHost(component: unknown, props: Record<string, unknown>): ReturnType<typeof mount> {
  const host = defineComponent({
    render() {
      return h(component as never, props as never);
    },
  });
  const wrapper = mount(host, { attachTo: document.body });
  cleanups.push(() => wrapper.unmount());
  return wrapper;
}

describe("vue root-state projection", () => {
  it("pagination renders every page of the folded range", async () => {
    mountHost(Pagination, { pageCount: 5, page: 1 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const pages = [...document.body.querySelectorAll("button[data-page]")].map((el) => el.getAttribute("data-page"));
    expect(pages).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("rating reads the resolved max and readOnly state", async () => {
    mountHost(Rating, { value: 2, max: 8, readOnly: true, label: "Quality" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const stars = [...document.body.querySelectorAll('[data-part="star"]')];
    expect(document.body.querySelector('[role="slider"]')?.getAttribute("aria-valuenow")).toBe("2");
    expect(stars).toHaveLength(8);
    expect(stars[0]?.tagName).toBe("SPAN");
  });

  it("select renders the selected text and its form carrier", async () => {
    mountHost(Select, {
      name: "choice",
      defaultValue: "b",
      options: [
        { value: "a", label: "Alpha" },
        { value: "b", label: "Beta" },
      ],
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.body.querySelector('[data-slot="select-trigger"]')?.textContent).toContain("Beta");
    expect(document.body.querySelector<HTMLInputElement>('[data-slot="select-carrier"]')?.value).toBe("b");
  });

  it("toast renders the host's messages", async () => {
    mountHost(Toast, { messages: [{ id: "saved", title: "Saved", status: "success" }] });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.body.textContent).toContain("Saved");
  });

  it("hover card renders its content while showing", async () => {
    mountHost(HoverCard, {
      open: true,
      label: "Preview",
      children: [{ tag: "p", children: ["Card copy"] }],
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.body.textContent).toContain("Card copy");
  });

  it("popover renders description children while showing", async () => {
    mountHost(Popover, {
      open: true,
      label: "Details",
      children: [{ tag: "p", children: ["Panel copy"] }],
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.body.textContent).toContain("Panel copy");
  });

  it("date picker mounts the real calendar in an open panel", async () => {
    mountHost(DatePicker, { defaultOpen: true, today: { year: 2024, month: 1, day: 15 } });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const panel = document.body.querySelector("[data-calendar-panel]");
    expect(panel).not.toBeNull();
    expect(panel?.querySelector('[role="grid"]')).not.toBeNull();
  });

  it("calendar moves DOM focus with the roving tab stop", async () => {
    mountHost(Calendar, { month: { year: 2024, month: 1, day: 15 }, today: { year: 2024, month: 1, day: 10 } });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const grid = document.body.querySelector('[role="grid"]');
    expect(grid).not.toBeNull();
    grid?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.activeElement?.getAttribute("data-date")).toBe("2024-01-11");
  });

});
