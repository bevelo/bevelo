// The time input on Solid's headless path.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { TimeInput } from "../src/time-input";

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

const segmentsOf = (root: HTMLElement): HTMLInputElement[] => [
  ...root.querySelectorAll<HTMLInputElement>('[data-part="input-segment"]'),
];

const typeInto = (input: HTMLInputElement, text: string): void => {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

const key = (element: Element, name: string, shiftKey = false): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", {
    key: name,
    shiftKey,
    bubbles: true,
    cancelable: true,
  });
  element.dispatchEvent(event);
  return event;
};

const blur = (input: HTMLInputElement): void => {
  input.focus();
  input.blur();
};

describe("Solid TimeInput", () => {
  it("renders two named spinbuttons, the separator and the group", () => {
    const view = renderView(() => (
      <TimeInput label="Starts at" defaultValue={{ hour: 9, minute: 30 }} />
    ));
    const root = view.firstElementChild as HTMLElement;
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("aria-label")).toBe("Starts at");
    expect(root.getAttribute("data-slot")).toBe("time-input");
    expect(root.getAttribute("data-part")).toBe("input");
    const [hour, minute] = segmentsOf(view);
    expect(hour?.getAttribute("aria-label")).toBe("Hour");
    expect(hour?.value).toBe("9");
    expect(hour?.getAttribute("aria-valuemax")).toBe("23");
    expect(minute?.getAttribute("aria-label")).toBe("Minute");
    expect(minute?.value).toBe("30");
    expect(view.querySelector("[data-separator]")?.textContent).toBe(":");
  });

  it("reports a time once both fields parse", () => {
    const onChange = vi.fn();
    const view = renderView(() => <TimeInput onChange={onChange} />);
    const [hour, minute] = segmentsOf(view);
    typeInto(hour!, "10");
    expect(onChange).not.toHaveBeenCalled();
    typeInto(minute!, "45");
    expect(onChange).toHaveBeenCalledWith({ hour: 10, minute: 45 });
    expect(segmentsOf(view)[0]?.value).toBe("10");
    expect(segmentsOf(view)[0]?.getAttribute("aria-valuenow")).toBe("10");
  });

  it("steps with the arrows and wraps each field", () => {
    const onChange = vi.fn();
    const view = renderView(() => (
      <TimeInput defaultValue={{ hour: 23, minute: 59 }} onChange={onChange} />
    ));
    const [hour, minute] = segmentsOf(view);
    const event = key(hour!, "ArrowUp");
    expect(event.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith({ hour: 0, minute: 59 });
    key(minute!, "ArrowUp");
    expect(onChange).toHaveBeenLastCalledWith({ hour: 0, minute: 0 });
  });

  it("settles the typed text on blur, clamping what it cannot parse", () => {
    const onChange = vi.fn();
    const view = renderView(() => (
      <TimeInput defaultValue={{ hour: 9, minute: 30 }} onChange={onChange} />
    ));
    const [hour] = segmentsOf(view);
    typeInto(hour!, "99");
    expect(segmentsOf(view)[0]?.getAttribute("data-invalid")).toBe("");
    blur(hour!);
    expect(onChange).toHaveBeenLastCalledWith({ hour: 23, minute: 30 });
    expect(segmentsOf(view)[0]?.value).toBe("23");
  });

  it("shows a 12-hour clock and parses the single field's AM/PM suffix", () => {
    const view = renderView(() => (
      <TimeInput hour12 defaultValue={{ hour: 21, minute: 5 }} />
    ));
    const [hour] = segmentsOf(view);
    expect(hour?.value).toBe("9");
    expect(hour?.getAttribute("aria-valuemax")).toBe("12");
    expect(hour?.getAttribute("aria-valuetext")).toBe("9 PM");
    dispose?.();
    dispose = undefined;
    document.body.innerHTML = "";

    const onChange = vi.fn();
    const single = renderView(() => (
      <TimeInput
        label="Bedtime"
        singleField
        defaultValue={{ hour: 9, minute: 30 }}
        onChange={onChange}
      />
    ));
    expect(segmentsOf(single)).toHaveLength(0);
    const field = single.querySelector<HTMLInputElement>("input");
    expect(field?.value).toBe("9:30");
    expect(field?.getAttribute("aria-label")).toBe("Bedtime");
    typeInto(field!, "9:30 pm");
    blur(field!);
    expect(onChange).toHaveBeenLastCalledWith({ hour: 21, minute: 30 });
  });

  it("keeps a controlled time the host did not accept", () => {
    const onChange = vi.fn();
    const [value, setValue] = createSignal<{ hour: number; minute: number }>({
      hour: 9,
      minute: 30,
    });
    const view = renderView(() => (
      <TimeInput value={value()} onChange={onChange} />
    ));
    const [hour] = segmentsOf(view);
    typeInto(hour!, "10");
    expect(onChange).toHaveBeenCalledWith({ hour: 10, minute: 30 });
    // The host did not accept it, so the controlled field shows its value again.
    expect(segmentsOf(view)[0]?.value).toBe("9");
    setValue({ hour: 11, minute: 30 });
    expect(segmentsOf(view)[0]?.value).toBe("11");
  });

  it("locks the fields when disabled or readOnly", () => {
    const view = renderView(() => (
      <TimeInput disabled defaultValue={{ hour: 9, minute: 30 }} />
    ));
    const [hour] = segmentsOf(view);
    expect(hour?.disabled).toBe(true);
    expect(view.firstElementChild?.getAttribute("aria-disabled")).toBe("true");
    dispose?.();
    dispose = undefined;
    document.body.innerHTML = "";

    const readOnly = renderView(() => (
      <TimeInput readOnly defaultValue={{ hour: 9, minute: 30 }} />
    ));
    expect(segmentsOf(readOnly)[0]?.readOnly).toBe(true);
  });
});
