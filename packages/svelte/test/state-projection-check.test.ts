// Root part state is the render state adapters share. The projection cases
// prove fields that only exist there render; the fallback cases prove parts
// without their own state still expose the machine state.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import Calendar from "../src/calendar.svelte";
import DatePicker from "../src/date-picker.svelte";
import HoverCard from "../src/hover-card.svelte";
import Label from "../src/label.svelte";
import Meter from "../src/meter.svelte";
import OtpInput from "../src/otp-input.svelte";
import Popover from "../src/popover.svelte";
import Progress from "../src/progress.svelte";
import Rating from "../src/rating.svelte";
import Select from "../src/select.svelte";
import TimeInput from "../src/time-input.svelte";
import Toast from "../src/toast.svelte";
import type { Child } from "@bevelo/core";
import Badge from "../src/badge.svelte";
import Kbd from "../src/kbd.svelte";
import Skeleton from "../src/skeleton.svelte";
import Spinner from "../src/spinner.svelte";

const apps: Array<Record<string, never>> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  flushSync();
  document.body.innerHTML = "";
});

function host(): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  return target;
}

function anchor(): HTMLButtonElement {
  const node = document.createElement("button");
  document.body.append(node);
  node.getBoundingClientRect = () =>
    ({ left: 10, top: 10, right: 60, bottom: 30, width: 50, height: 20, x: 10, y: 10, toJSON: () => ({}) }) as DOMRect;
  return node;
}

const date = (year: number, month: number, day: number) => ({ year, month, day });

const key = (target: Element, name: string): void => {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  flushSync();
};

describe("svelte root-state projection", () => {
  it("rating reads the resolved max and readOnly state", () => {
    const root = host();
    apps.push(mount(Rating, { target: root, props: { value: 2, max: 8, readOnly: true, label: "Quality" } }) as never);
    flushSync();
    const slider = root.querySelector('[role="slider"]');
    const stars = [...root.querySelectorAll('[data-part="star"]')];
    expect(slider?.getAttribute("aria-valuenow")).toBe("2");
    expect(stars).toHaveLength(8);
    expect(stars[0]?.tagName).toBe("SPAN");
  });

  it("select renders the selected text and its form carrier", () => {
    const root = host();
    apps.push(
      mount(Select, {
        target: root,
        props: {
          name: "choice",
          defaultValue: "b",
          options: [
            { value: "a", label: "Alpha" },
            { value: "b", label: "Beta" },
          ],
        },
      }) as never,
    );
    flushSync();
    expect(root.querySelector('[data-slot="select-trigger"]')?.textContent).toContain("Beta");
    expect(root.querySelector<HTMLInputElement>('[data-slot="select-carrier"]')?.value).toBe("b");
  });

  it("toast renders the host's messages", () => {
    const root = host();
    apps.push(
      mount(Toast, {
        target: root,
        props: { messages: [{ id: "saved", title: "Saved", status: "success" }] },
      }) as never,
    );
    flushSync();
    expect(document.body.textContent).toContain("Saved");
  });

  it("hover card renders its content while showing", () => {
    const root = host();
    const trigger = anchor();
    const body: Child[] = [{ tag: "p", children: ["Card copy"] }];
    apps.push(
      mount(HoverCard, {
        target: root,
        props: { open: true, label: "Preview", anchor: () => trigger, children: body },
      }) as never,
    );
    flushSync();
    expect(document.body.textContent).toContain("Card copy");
  });

  it("popover renders description children while showing", () => {
    const root = host();
    const trigger = anchor();
    const body: Child[] = [{ tag: "p", children: ["Panel copy"] }];
    apps.push(
      mount(Popover, {
        target: root,
        props: { open: true, label: "Details", anchor: () => trigger, children: body },
      }) as never,
    );
    flushSync();
    expect(document.body.textContent).toContain("Panel copy");
  });

  it("date picker mounts the real calendar in an open panel", () => {
    const root = host();
    apps.push(
      mount(DatePicker, {
        target: root,
        props: { defaultOpen: true, today: date(2024, 1, 15) },
      }) as never,
    );
    flushSync();
    const panel = document.body.querySelector("[data-calendar-panel]");
    expect(panel).not.toBeNull();
    expect(panel?.querySelector('[role="grid"]')).not.toBeNull();
  });

  it("calendar moves DOM focus with the roving tab stop", () => {
    const root = host();
    apps.push(
      mount(Calendar, {
        target: root,
        props: { month: date(2024, 1, 15), today: date(2024, 1, 10) },
      }) as never,
    );
    flushSync();
    const grid = root.querySelector('[role="grid"]');
    expect(grid).not.toBeNull();
    key(grid as Element, "ArrowRight");
    expect(document.activeElement?.getAttribute("data-date")).toBe("2024-01-11");
  });
  it("otp input keeps the resolved length and grouping", () => {
    const root = host();
    apps.push(mount(OtpInput, { target: root, props: { length: 4, groupSize: 2 } }) as never);
    flushSync();
    expect(root.querySelectorAll('[data-slot="otp-input-slot"]')).toHaveLength(4);
    expect(root.textContent).toContain("–");
  });

  it("time input keeps the single-field projection", () => {
    const root = host();
    apps.push(mount(TimeInput, { target: root, props: { singleField: true } }) as never);
    flushSync();
    expect(root.querySelectorAll('[data-slot="time-input-segment"]')).toHaveLength(0);
    expect(root.querySelectorAll("input")).toHaveLength(1);
  });

  it("progress and meter keep their machine-backed text", () => {
    const root = host();
    apps.push(mount(Progress, { target: root, props: { value: 25, label: "Upload", showLabel: true, showValue: true } }) as never);
    apps.push(mount(Meter, { target: root, props: { value: 4, label: "Storage", showLabel: true } }) as never);
    flushSync();
    expect(root.textContent).toContain("Upload");
    expect(root.textContent).toContain("25%");
    expect(root.textContent).toContain("Storage");
  });

  it("label keeps its text and required marker", () => {
    const root = host();
    apps.push(mount(Label, { target: root, props: { label: "Email", required: true } }) as never);
    flushSync();
    expect(root.textContent).toContain("Email");
    expect(root.textContent).toContain("*");
  });


  it("badge renders its projected label", () => {
    const root = host();
    apps.push(mount(Badge, { target: root, props: { label: "Beta" } }) as never);
    flushSync();
    expect(root.textContent).toContain("Beta");
  });

  it("kbd keeps its machine-backed chord and separator", () => {
    const root = host();
    apps.push(mount(Kbd, { target: root, props: { keys: ["⌘", "K"], separator: "+" } }) as never);
    flushSync();
    expect(root.textContent).toBe("⌘+K");
  });

  it("skeleton keeps its machine-backed text line count", () => {
    const root = host();
    apps.push(mount(Skeleton, { target: root, props: { shape: "text", lines: 3 } }) as never);
    flushSync();
    expect(root.querySelectorAll('[data-part="line"]')).toHaveLength(3);
  });


  it("spinner keeps its machine-backed label and announcement", () => {
    const root = host();
    apps.push(mount(Spinner, { target: root, props: { label: "Saving" } }) as never);
    flushSync();
    const spinner = root.querySelector('[data-slot="spinner"]');
    expect(spinner?.getAttribute("role")).toBe("status");
    expect(spinner?.getAttribute("aria-label")).toBe("Saving");
  });

});
