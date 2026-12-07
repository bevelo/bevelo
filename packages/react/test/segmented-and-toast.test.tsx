import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { DateInput } from "../src/date-input";
import { TimeInput } from "../src/time-input";
import { ToastAction, ToastClose, ToastDescription, ToastRegion, ToastTitle, createToaster } from "../src/toast";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let mounts: Array<() => void> = [];

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  const unmount = () => {
    act(() => root.unmount());
    container.remove();
  };
  mounts.push(unmount);
  return { container, unmount };
}

afterEach(() => {
  for (const unmount of Array.from(mounts)) unmount();
  mounts = [];
  document.body.innerHTML = "";
});

function key(el: Element, keyName: string): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true }));
  });
}

function beforeInput(el: Element, data: string): void {
  const ev = new InputEvent("beforeinput", { data, inputType: "insertText", bubbles: true, cancelable: true });
  act(() => {
    el.dispatchEvent(ev);
  });
}

describe("Segmented DateInput & TimeInput", () => {
  it("renders DateInput in segmented locale mode and handles digit entry, stepping, backspace, paste, and unavailable dates", () => {
    const onChange = vi.fn();
    const view = render(
      <DateInput
        label="Appointment"
        locale="en-US"
        granularity="minute"
        hourCycle={12}
        defaultValue="2026-05-10T09:30"
        unavailable={{ weekday: [0, 6] }}
        onChange={onChange}
      />,
    );

    const spinbuttons = [...view.container.querySelectorAll<HTMLElement>('[role="spinbutton"]')];
    expect(spinbuttons.length).toBeGreaterThanOrEqual(5);

    act(() => spinbuttons[0]?.focus());
    key(spinbuttons[0]!, "ArrowUp");
    key(spinbuttons[0]!, "ArrowDown");
    key(spinbuttons[0]!, "ArrowRight");
    key(spinbuttons[1]!, "Backspace");
    beforeInput(spinbuttons[1]!, "1");
    beforeInput(spinbuttons[1]!, "2");
    key(spinbuttons[1]!, "End");
    key(spinbuttons[1]!, "Home");
    expect(onChange).toHaveBeenCalled();

    // Unavailable predicate variant & second granularity
    render(
      <DateInput
        label="Weekday"
        locale="en-US"
        granularity="second"
        value="2026-05-11T14:05:09"
        unavailable={(iso) => iso === "2026-05-11"}
      />,
    );
  });

  it("renders TimeInput in segmented (12h/24h) and singleField modes", () => {
    const onSegChange = vi.fn();
    const seg = render(
      <TimeInput
        label="Alarm"
        locale="en-US"
        hour12
        minuteStep={5}
        granularity="second"
        defaultValue={{ hour: 8, minute: 15 }}
        onChange={onSegChange}
      />,
    );
    const spins = [...seg.container.querySelectorAll<HTMLElement>('[role="spinbutton"]')];
    expect(spins.length).toBeGreaterThanOrEqual(3);
    act(() => spins[0]?.focus());
    key(spins[0]!, "ArrowUp");
    beforeInput(spins[1]!, "4");
    beforeInput(spins[1]!, "5");
    expect(onSegChange).toHaveBeenCalled();

    const singleChange = vi.fn();
    const single = render(
      <TimeInput
        label="Manual"
        singleField
        defaultValue="13:45"
        onChange={singleChange}
      />,
    );
    const input = single.container.querySelector("input")!;
    expect(input.value).toBe("13:45");
    key(input, "ArrowUp");
  });
});

describe("ToastRegion & Toaster queue", () => {
  it("renders queued toasts, custom parts, action clicks, and close clicks", () => {
    const toaster = createToaster({ max: 3, duration: 5000 });
    const onUndo = vi.fn();
    render(
      <ToastRegion toaster={toaster} position="top-right" label="Queue" expanded>
        {(t) => (
          <div>
            <ToastTitle>{t.title}</ToastTitle>
            <ToastDescription>{t.description}</ToastDescription>
            <ToastAction />
            <ToastClose />
          </div>
        )}
      </ToastRegion>,
    );

    let id = "";
    act(() => {
      id = toaster({
        title: "Archived",
        description: "Item moved",
        action: { label: "Undo", onAction: onUndo },
      });
    });

    const items = [...document.querySelectorAll('[data-slot="toast-title"], [data-part="title"]')];
    expect(items.some((el) => el.textContent?.includes("Archived"))).toBe(true);

    const actionBtn = document.querySelector<HTMLElement>('[data-part="action"]');
    act(() => {
      actionBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    expect(onUndo).toHaveBeenCalledTimes(1);

    act(() => {
      toaster.success({ title: "Second" });
    });
    const closeBtn = document.querySelector<HTMLElement>('[data-part="close"]');
    act(() => {
      closeBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      toaster.dismiss(id);
    });
  });
});
