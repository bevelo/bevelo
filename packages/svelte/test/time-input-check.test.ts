// The time input's segmented editing, wrapping, parsing, and controlled behavior in svelte.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import TimeInput from "../src/time-input.svelte";
import BindHarness from "./time-input-bind-harness.svelte";

const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});
function mountTime(props: Record<string, unknown>, component: unknown = TimeInput): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(component as typeof TimeInput, { target, props }) as never);
  flushSync();
  return target;
}
const segmentsOf = (root: ParentNode): HTMLInputElement[] => [...root.querySelectorAll<HTMLInputElement>("[role='spinbutton']")];
const typeInto = (element: HTMLInputElement, value: string): void => {
  element.value = value;
  element.dispatchEvent(new InputEvent("input", { bubbles: true }));
  flushSync();
};
const key = (element: Element, key: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  flushSync();
  return event;
};
const blur = (element: HTMLElement): void => {
  element.dispatchEvent(new FocusEvent("blur"));
  flushSync();
};

describe("svelte time input", () => {
  it("renders two named spinbuttons, the separator, and the group", () => {
    const view = mountTime({ label: "Starts at", defaultValue: { hour: 9, minute: 30 } });
    expect((view.firstElementChild as HTMLElement).getAttribute("role")).toBe("group");
    const [hour, minute] = segmentsOf(view);
    expect(hour?.getAttribute("aria-label")).toBe("Hour");
    expect(hour?.value).toBe("9");
    expect(minute?.getAttribute("aria-label")).toBe("Minute");
    expect(minute?.value).toBe("30");
    expect(view.querySelector("[data-separator]")?.textContent).toBe(":");
  });

  it("reports a time once both fields parse", () => {
    const onChange = vi.fn();
    const view = mountTime({ onChange });
    const [hour, minute] = segmentsOf(view);
    typeInto(hour!, "10");
    expect(onChange).not.toHaveBeenCalled();
    typeInto(minute!, "45");
    expect(onChange).toHaveBeenCalledWith({ hour: 10, minute: 45 });
    expect(segmentsOf(view)[0]?.getAttribute("aria-valuenow")).toBe("10");
  });

  it("steps with the arrows and wraps each field", () => {
    const onChange = vi.fn();
    const view = mountTime({ defaultValue: { hour: 23, minute: 59 }, onChange });
    const [hour, minute] = segmentsOf(view);
    expect(key(hour!, "ArrowUp").defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith({ hour: 0, minute: 59 });
    key(minute!, "ArrowUp");
    expect(onChange).toHaveBeenLastCalledWith({ hour: 0, minute: 0 });
  });

  it("settles typed text on blur, clamping what it cannot parse", () => {
    const onChange = vi.fn();
    const view = mountTime({ defaultValue: { hour: 9, minute: 30 }, onChange });
    const [hour] = segmentsOf(view);
    typeInto(hour!, "99");
    expect(segmentsOf(view)[0]?.getAttribute("data-invalid")).toBe("");
    blur(hour!);
    expect(onChange).toHaveBeenLastCalledWith({ hour: 23, minute: 30 });
    expect(segmentsOf(view)[0]?.value).toBe("23");
  });

  it("shows a 12-hour clock and parses the single field AM/PM suffix", () => {
    const view = mountTime({ hour12: true, defaultValue: { hour: 21, minute: 5 } });
    expect(segmentsOf(view)[0]?.value).toBe("9");
    expect(segmentsOf(view)[0]?.getAttribute("aria-valuetext")).toBe("9 PM");

    const onChange = vi.fn();
    const single = mountTime({ label: "Bedtime", singleField: true, defaultValue: { hour: 9, minute: 30 }, onChange });
    expect(segmentsOf(single)).toHaveLength(0);
    const field = single.querySelector<HTMLInputElement>("input")!;
    expect(field.value).toBe("9:30");
    typeInto(field, "9:30 pm");
    blur(field);
    expect(onChange).toHaveBeenLastCalledWith({ hour: 21, minute: 30 });
  });

  it("writes a bound time back and keeps one the host refused", () => {
    const onChange = vi.fn();
    const view = mountTime({ onChange }, BindHarness);
    typeInto(segmentsOf(view)[0]!, "10");
    expect(onChange).toHaveBeenCalledWith({ hour: 10, minute: 30 });
    expect(view.querySelector("output")?.textContent).toBe("10:30");

    const refused = mountTime({ refuse: true, onChange }, BindHarness);
    typeInto(segmentsOf(refused)[0]!, "11");
    expect(onChange).toHaveBeenLastCalledWith({ hour: 11, minute: 30 });
    expect(segmentsOf(refused)[0]?.value).toBe("9");
  });

  it("renders the period button on a 12-hour clock with the given words", () => {
    const view = mountTime({ hour12: true, defaultValue: { hour: 21, minute: 5 }, amLabel: "am", pmLabel: "pm" });
    expect(view.querySelector("[data-period]")?.textContent).toBe("pm");
  });

  it("locks the fields when disabled or readOnly", () => {
    const disabled = mountTime({ disabled: true, defaultValue: { hour: 9, minute: 30 } });
    expect(segmentsOf(disabled)[0]?.disabled).toBe(true);
    const readOnly = mountTime({ readOnly: true, defaultValue: { hour: 9, minute: 30 } });
    expect(segmentsOf(readOnly)[0]?.readOnly).toBe(true);
  });
});
