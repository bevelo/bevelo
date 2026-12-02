// Toasts on Solid's headless path.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { PRESENCE_TIMEOUT } from "@bevelo/core";
import { Toast } from "../src/toast";
import type { ToastHandle } from "../src/toast";
import { ToastClosePart, ToastRootPart, ToastTitlePart } from "../src/toast-parts";
import type { ToastMessage, ToastSchedule } from "@bevelo/core/primitives/toast";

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
  for (const root of document.querySelectorAll("[data-ui-layer-root]")) {
    root.replaceChildren();
  }
  document.body.innerHTML = "";
  container = undefined;
});

interface Scheduled {
  readonly run: () => void;
  readonly ms: number;
  cancelled: boolean;
}

/** Records what the component asked to schedule, so a timer can be fired by hand. */
function scheduler(): { schedule: ToastSchedule; scheduled: Scheduled[] } {
  const scheduled: Scheduled[] = [];
  return {
    scheduled,
    schedule: (run, ms) => {
      const entry: Scheduled = { run, ms, cancelled: false };
      scheduled.push(entry);
      return {
        cancel() {
          entry.cancelled = true;
        },
      };
    },
  };
}

const region = (): HTMLElement | null => document.querySelector<HTMLElement>('[role="region"]');

const items = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>("[data-id]")];

const message = (overrides: Partial<ToastMessage> = {}): ToastMessage => ({
  id: "one",
  title: "Saved",
  ...overrides,
});

/** Waits out a closing toast's deferred removal. */
async function settleExit(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, PRESENCE_TIMEOUT + 40));
}

describe("Solid Toast", () => {
  it("renders a labelled region into the layer root", () => {
    renderView(() => <Toast />);
    const element = region();
    expect(element).not.toBeNull();
    expect(element?.getAttribute("aria-label")).toBe("Notifications");
    expect(element?.getAttribute("data-position")).toBe("bottom-right");
    expect(element?.getAttribute("data-slot")).toBe("toast-region");
    expect(element?.closest("[data-ui-layer-root]")).not.toBeNull();
  });

  it("takes the region's label and position from props", () => {
    renderView(() => <Toast label="Alerts" position="top-center" />);
    expect(region()?.getAttribute("aria-label")).toBe("Alerts");
    expect(region()?.getAttribute("data-position")).toBe("top-center");
  });

  it("renders one status message with its title, description and close button", () => {
    renderView(() => <Toast messages={[message({ description: "All changes are live." })]} />);
    const [item] = items();
    expect(item?.getAttribute("role")).toBe("status");
    expect(item?.getAttribute("data-status")).toBe("info");
    expect(item?.getAttribute("data-state")).toBe("open");
    expect(item?.getAttribute("aria-atomic")).toBe("true");
    expect(item?.querySelector('[data-part="title"]')?.textContent).toContain("Saved");
    expect(item?.querySelector('[data-part="icon"]')?.querySelector("svg")).not.toBeNull();
    expect(item?.querySelector('[data-part="description"]')?.textContent).toBe(
      "All changes are live.",
    );
    expect(item?.querySelector('[data-part="close"]')?.getAttribute("aria-label")).toBe("Dismiss");
  });

  it("uses an assertive alert role for errors and status for the rest", () => {
    renderView(() => (
      <Toast
        messages={[
          message({ id: "error", status: "error" }),
          message({ id: "success", status: "success" }),
        ]}
      />
    ));
    const [error, success] = items();
    expect(error?.getAttribute("role")).toBe("alert");
    expect(error?.getAttribute("data-status")).toBe("error");
    expect(success?.getAttribute("role")).toBe("status");
    expect(success?.getAttribute("data-status")).toBe("success");
  });

  it("keeps the host's order and gives each message its own close button", () => {
    renderView(() => (
      <Toast
        dismissLabel="Dismiss notification"
        messages={[message({ id: "a" }), message({ id: "b", title: "Later" })]}
      />
    ));
    expect(items().map((item) => item.getAttribute("data-id"))).toEqual(["a", "b"]);
    for (const item of items()) {
      expect(item.querySelector("button")?.getAttribute("aria-label")).toBe(
        "Dismiss notification",
      );
    }
  });

  it("dismisses a message and keeps its node for the exit, then drops it", async () => {
    const onDismiss = vi.fn();
    renderView(() => <Toast messages={[message()]} onDismiss={onDismiss} />);
    const close = items()[0]?.querySelector("button");
    close?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledWith("one");
    expect(items()).toHaveLength(1);
    expect(items()[0]?.getAttribute("data-state")).toBe("closed");
    expect(items()[0]?.hasAttribute("data-ending-style")).toBe(true);
    // Solid writes `inert` as the live property (the one the browser honours),
    // not as a reflected attribute, so either channel is the contract here.
    const closing = items()[0] as (HTMLElement & { inert?: unknown }) | undefined;
    expect(Boolean(closing?.inert) || closing?.hasAttribute("inert") === true).toBe(true);

    await settleExit();
    expect(items()).toHaveLength(0);
  });

  it("schedules a duration once and auto-dismisses when it runs", () => {
    const { schedule, scheduled } = scheduler();
    const onDismiss = vi.fn();
    renderView(() => (
      <Toast messages={[message({ duration: 1000 })]} schedule={schedule} onDismiss={onDismiss} />
    ));
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]?.ms).toBe(1000);
    scheduled[0]?.run();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(items()[0]?.getAttribute("data-state")).toBe("closed");
  });

  it("schedules nothing for a message without a duration", () => {
    const { schedule, scheduled } = scheduler();
    renderView(() => <Toast messages={[message()]} schedule={schedule} />);
    expect(scheduled).toHaveLength(0);
  });

  it("banks the remaining time on pointerover and resumes it on pointerout", () => {
    let clock = 1000;
    const { schedule, scheduled } = scheduler();
    renderView(() => (
      <Toast messages={[message({ duration: 4000 })]} schedule={schedule} now={() => clock} />
    ));
    expect(scheduled).toHaveLength(1);

    clock += 2000;
    region()?.dispatchEvent(new Event("pointerover", { bubbles: true }));
    expect(scheduled[0]?.cancelled).toBe(true);
    expect(region()?.getAttribute("data-expanded")).toBe("");

    clock += 5000;
    region()?.dispatchEvent(new Event("pointerout", { bubbles: true }));
    expect(scheduled).toHaveLength(2);
    expect(scheduled[1]?.ms).toBe(2000);
    expect(scheduled[1]?.cancelled).toBe(false);
  });

  it("pauses on focus inside the region and resumes when focus leaves", () => {
    let clock = 0;
    const { schedule, scheduled } = scheduler();
    renderView(() => (
      <Toast messages={[message({ duration: 3000 })]} schedule={schedule} now={() => clock} />
    ));
    clock += 1000;
    region()?.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(scheduled[0]?.cancelled).toBe(true);
    clock += 4000;
    region()?.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, relatedTarget: document.body }),
    );
    expect(scheduled).toHaveLength(2);
    expect(scheduled[1]?.ms).toBe(2000);
  });

  it("renders an action with its ring and reports the press", () => {
    const onAction = vi.fn();
    renderView(() => (
      <Toast
        messages={[
          message({ id: "undo-me", action: { label: "Undo" }, duration: 5000 }),
          message({ id: "stay", title: "Pinned", action: { label: "Open" } }),
        ]}
        onAction={onAction}
      />
    ));
    const [first, second] = items();
    expect(first?.querySelector('[data-part="action"]')?.textContent).toBe("Undo");
    expect(first?.querySelector('[data-part="timer-ring"]')).not.toBeNull();
    expect(second?.querySelector('[data-part="timer-ring"]')).toBeNull();

    first
      ?.querySelector('[data-part="action"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith("undo-me");
  });

  it("renders a determinate progress bar clamped to 0-100", () => {
    renderView(() => (
      <Toast
        messages={[
          message({ id: "p1", title: "Half", progress: 0.5 }),
          message({ id: "p2", title: "Over", progress: 1.7 }),
        ]}
      />
    ));
    const bars = [...document.querySelectorAll<HTMLElement>('[role="progressbar"]')];
    expect(bars).toHaveLength(2);
    expect(bars[0]?.getAttribute("aria-valuenow")).toBe("50");
    expect(bars[1]?.getAttribute("aria-valuenow")).toBe("100");
    expect(bars[0]?.querySelector('[data-part="progress-fill"]')?.getAttribute("style")).toContain(
      "50%",
    );
  });

  it("dismisses through the imperative api on ref", () => {
    const holder: { value: ToastHandle | null } = { value: null };
    const onDismiss = vi.fn();
    renderView(() => (
      <Toast
        messages={[message()]}
        onDismiss={onDismiss}
        ref={(value) => {
          holder.value = value;
        }}
      />
    ));
    expect(holder.value).not.toBeNull();
    (holder.value as unknown as ToastHandle).api.dismiss("one");
    expect(onDismiss).toHaveBeenCalledWith("one");
    expect(items()[0]?.getAttribute("data-state")).toBe("closed");
  });

  it("composes the region from the exported parts", () => {
    renderView(() => (
      <ToastRootPart messages={[message()]} label="Alerts">
        <ToastTitlePart />
        <ToastClosePart />
      </ToastRootPart>
    ));
    expect(region()?.getAttribute("aria-label")).toBe("Alerts");
    expect(document.querySelector('[data-part="title"]')).not.toBeNull();
    expect(document.querySelector('[data-part="close"]')?.getAttribute("aria-label")).toBe(
      "Dismiss",
    );
  });

  it("removes the portalled region on unmount", () => {
    renderView(() => <Toast messages={[message()]} />);
    expect(region()).not.toBeNull();
    dispose?.();
    dispose = undefined;
    expect(region()).toBeNull();
  });

  it("follows a reactive message list", () => {
    const [messages, setMessages] = createSignal<ToastMessage[]>([]);
    renderView(() => <Toast messages={messages()} />);
    expect(items()).toHaveLength(0);
    setMessages([{ id: "late", title: "Later" }]);
    expect(items()).toHaveLength(1);
    expect(items()[0]?.getAttribute("data-id")).toBe("late");
    setMessages([]);
    expect(items()).toHaveLength(0);
  });
});
