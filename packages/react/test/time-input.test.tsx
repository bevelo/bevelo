// The time input on the headless path: the primitive owns the field text, the
// parsing and the value; React owns the spinbuttons. These pin the markup, the
// typing/commit contract, the wrapping steps, the 12-hour text and the
// controlled snap-back.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { TimeInput } from "../src/time-input";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

const segmentsOf = (root: HTMLElement): HTMLInputElement[] => [
  ...root.querySelectorAll<HTMLInputElement>('[data-part="input-segment"]'),
];

const typeInto = (input: HTMLInputElement, text: string): void => {
  act(() => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const key = (element: Element, name: string): void => {
  act(() => {
    element.dispatchEvent(
      new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
    );
  });
};

const blur = (input: HTMLInputElement): void => {
  act(() => {
    input.focus();
    input.blur();
  });
};

describe("TimeInput", () => {
  it("renders two named spinbuttons, their separator and the group", () => {
    const view = render(<TimeInput label="Starts at" defaultValue={{ hour: 9, minute: 30 }} />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("aria-label")).toBe("Starts at");
    expect(root.getAttribute("data-slot")).toBe("time-input");
    expect(root.getAttribute("data-part")).toBe("input");
    expect(root.getAttribute("data-state")).toBe("filled");
    expect(root.getAttribute("data-step")).toBe("1");

    const [hour, minute] = segmentsOf(view.container);
    expect(hour?.getAttribute("role")).toBe("spinbutton");
    expect(hour?.getAttribute("aria-label")).toBe("Hour");
    expect(hour?.value).toBe("9");
    expect(hour?.getAttribute("aria-valuemin")).toBe("0");
    expect(hour?.getAttribute("aria-valuemax")).toBe("23");
    expect(hour?.getAttribute("aria-valuenow")).toBe("9");
    expect(hour?.getAttribute("data-slot")).toBe("time-input-segment");
    expect(minute?.getAttribute("aria-label")).toBe("Minute");
    expect(minute?.value).toBe("30");
    expect(minute?.getAttribute("aria-valuemax")).toBe("59");

    expect(view.container.querySelector("[data-separator]")?.textContent).toBe(":");
    expect(view.container.querySelector("[data-separator]")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    view.unmount();
  });

  it("reports a time only once both fields parse", () => {
    const onChange = vi.fn();
    const view = render(<TimeInput onChange={onChange} />);
    const [hour, minute] = segmentsOf(view.container);
    typeInto(hour!, "10");
    // The minute is still empty: a half a time is not a time.
    expect(onChange).not.toHaveBeenCalled();
    typeInto(minute!, "45");
    expect(onChange).toHaveBeenCalledWith({ hour: 10, minute: 45 });
    // The typed text stays on screen, and the spinbutton state follows it.
    expect(segmentsOf(view.container)[0]?.value).toBe("10");
    expect(segmentsOf(view.container)[0]?.getAttribute("aria-valuenow")).toBe("10");
    view.unmount();
  });

  it("steps the hour and minute with the arrows, wrapping each field", () => {
    const onChange = vi.fn();
    const view = render(
      <TimeInput defaultValue={{ hour: 23, minute: 59 }} onChange={onChange} />,
    );
    const [hour, minute] = segmentsOf(view.container);
    key(hour!, "ArrowUp");
    expect(onChange).toHaveBeenLastCalledWith({ hour: 0, minute: 59 });
    key(minute!, "ArrowUp");
    expect(onChange).toHaveBeenLastCalledWith({ hour: 0, minute: 0 });
    key(minute!, "ArrowDown");
    expect(onChange).toHaveBeenLastCalledWith({ hour: 0, minute: 59 });
    view.unmount();
  });

  it("settles the typed text on blur, clamping what it cannot parse", () => {
    const onChange = vi.fn();
    const view = render(<TimeInput defaultValue={{ hour: 9, minute: 30 }} onChange={onChange} />);
    const [hour] = segmentsOf(view.container);
    typeInto(hour!, "99");
    expect(segmentsOf(view.container)[0]?.getAttribute("data-invalid")).toBe("");
    // 99 does not parse as an hour, so the blur clamps it rather than reporting
    // a time nobody typed.
    blur(hour!);
    expect(onChange).toHaveBeenLastCalledWith({ hour: 23, minute: 30 });
    expect(segmentsOf(view.container)[0]?.value).toBe("23");
    view.unmount();
  });

  it("shows a 12-hour clock with zero-padded minutes and an interactive AM/PM toggle", () => {
    const onChange = vi.fn();
    const view = render(
      <TimeInput hour12 defaultValue={{ hour: 21, minute: 5 }} onChange={onChange} />,
    );
    const [hour, minute] = segmentsOf(view.container);
    expect(hour?.value).toBe("9");
    expect(minute?.value).toBe("05");
    expect(hour?.getAttribute("aria-valuemax")).toBe("12");
    expect(hour?.getAttribute("aria-valuetext")).toBe("9 PM");
    const periodBtn = view.container.querySelector<HTMLButtonElement>('[data-slot="time-input-period"]');
    expect(periodBtn?.textContent).toBe("PM");
    act(() => periodBtn?.click());
    expect(onChange).toHaveBeenLastCalledWith({ hour: 9, minute: 5 });
    expect(view.container.querySelector<HTMLButtonElement>('[data-slot="time-input-period"]')?.textContent).toBe("AM");
    // 9 AM stepped back to 9 PM before stepping hour forward:
    act(() => view.container.querySelector<HTMLButtonElement>('[data-slot="time-input-period"]')?.click());
    // 9 PM wrapped forward is 10 PM, then 11, then 12, then 1 AM.
    key(segmentsOf(view.container)[0]!, "ArrowUp");
    expect(onChange).toHaveBeenLastCalledWith({ hour: 22, minute: 5 });
    expect(segmentsOf(view.container)[1]?.getAttribute("data-slot")).toBe("time-input-segment");
    view.unmount();
  });

  it("renders one field in the single-field shape and parses an AM/PM suffix", () => {
    const onChange = vi.fn();
    const view = render(
      <TimeInput label="Bedtime" singleField defaultValue={{ hour: 9, minute: 30 }} onChange={onChange} />,
    );
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.getAttribute("role")).toBeNull();
    expect(root.getAttribute("data-single")).toBe("");
    expect(segmentsOf(view.container)).toHaveLength(0);
    const field = view.container.querySelector<HTMLInputElement>("input");
    expect(field?.value).toBe("9:30");
    expect(field?.getAttribute("aria-label")).toBe("Bedtime");
    typeInto(field!, "9:30 pm");
    blur(field!);
    expect(onChange).toHaveBeenLastCalledWith({ hour: 21, minute: 30 });
    view.unmount();
  });

  it("keeps a controlled time the host did not accept", () => {
    const onChange = vi.fn();
    const view = render(<TimeInput value={{ hour: 9, minute: 30 }} onChange={onChange} />);
    const [hour] = segmentsOf(view.container);
    typeInto(hour!, "10");
    expect(onChange).toHaveBeenCalledWith({ hour: 10, minute: 30 });
    // The host did not update `value`, so the controlled field goes back to it.
    expect(segmentsOf(view.container)[0]?.value).toBe("9");

    view.rerender(<TimeInput value={{ hour: 11, minute: 30 }} onChange={onChange} />);
    expect(segmentsOf(view.container)[0]?.value).toBe("11");
    view.unmount();
  });

  it("disables and locks the fields without losing their text", () => {
    const view = render(
      <TimeInput disabled defaultValue={{ hour: 9, minute: 30 }} />,
    );
    const [hour, minute] = segmentsOf(view.container);
    expect(hour?.disabled).toBe(true);
    expect(minute?.disabled).toBe(true);
    expect(hour?.value).toBe("9");
    expect(view.container.firstElementChild?.getAttribute("aria-disabled")).toBe("true");
    view.unmount();

    const readOnly = render(<TimeInput readOnly defaultValue={{ hour: 9, minute: 30 }} />);
    const [locked] = segmentsOf(readOnly.container);
    expect(locked?.readOnly).toBe(true);
    expect(locked?.getAttribute("data-invalid")).toBeNull();
    readOnly.unmount();
  });
});
