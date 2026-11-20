import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { toast } from "../src/components/toast";
import type { ToastMessage, ToastSchedule } from "../src/components/toast";
import { flush } from "../src/signal";
import { layerRoot, PRESENCE_TIMEOUT, setAnnouncer, setInertOuter, setLayerRoot } from "../src/platform";

type Instance = ReturnType<typeof toast>;

const instances: Instance[] = [];

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  setAnnouncer(undefined);
  layerRoot().replaceChildren();
  setInertOuter(false);
  setLayerRoot(undefined);
  document.body.innerHTML = "";
  document.documentElement.style.overflow = "";
  document.body.style.paddingRight = "";
});

interface Scheduled {
  readonly run: () => void;
  readonly ms: number;
  cancelled: boolean;
}

/** Records what the component asked to schedule, so a timer can be fired by hand. */
function scheduler() {
  const scheduled: Scheduled[] = [];
  const schedule: ToastSchedule = (run, ms) => {
    const entry: Scheduled = { run, ms, cancelled: false };
    scheduled.push(entry);
    return {
      cancel() {
        entry.cancelled = true;
      },
    };
  };
  return { schedule, scheduled };
}

function mount(options: Parameters<typeof toast>[0] = {}): Instance {
  const instance = toast(options);
  instances.push(instance);
  return instance;
}

/**
 * Waits for a dismissed message's deferred removal.
 *
 * A closing toast stays in the document while its exit runs ("The closing toast
 * slides back out the way it came"); jsdom has no `getAnimations`, so the
 * documented fallback is a timer and the node leaves one task after the
 * dismissal's flush. The dismissal itself (onDismiss, the live set) is immediate.
 */
async function settleExit(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, PRESENCE_TIMEOUT + 20));
  flush();
}

function region(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="region"]');
}

function items(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-id]')];
}

const message = (overrides: Partial<ToastMessage> = {}): ToastMessage => ({
  id: "one",
  title: "Saved",
  ...overrides,
});

describe("toast region", () => {
  it("renders a labelled region into the layer root", () => {
    mount();
    flush();
    const element = region();
    expect(element).not.toBeNull();
    expect(element?.getAttribute("aria-label")).toBe("Notifications");
    expect(element?.getAttribute("data-position")).toBe("bottom-right");
    expect(element?.closest("[data-ui-kit-layer-root]")).not.toBeNull();
  });

  it("takes the region's label and position from props", () => {
    mount({ label: "Alerts", position: "top-center" });
    flush();
    expect(region()?.getAttribute("aria-label")).toBe("Alerts");
    expect(region()?.getAttribute("data-position")).toBe("top-center");
  });

  it("renders one status message with its title", () => {
    mount({ messages: [message()] });
    flush();
    const [item] = items();
    expect(item?.getAttribute("role")).toBe("status");
    expect(item?.getAttribute("data-status")).toBe("info");
    expect(item?.textContent).toContain("Saved");
    expect(item?.querySelector('[data-part="title"]')?.textContent).toBe("Saved");
  });

  it("renders a description only when one is given", () => {
    mount({ messages: [message({ description: "All changes are live." })] });
    flush();
    expect(items()[0]?.querySelector('[data-part="description"]')?.textContent).toBe(
      "All changes are live.",
    );
    mount({ messages: [message({ id: "two" })] });
    flush();
    expect(items()[1]?.querySelector('[data-part="description"]')).toBeNull();
  });

  it("uses an assertive alert role for errors and status for the rest", () => {
    mount({
      messages: [
        message({ id: "error", status: "error" }),
        message({ id: "success", status: "success" }),
      ],
    });
    flush();
    const [error, success] = items();
    expect(error?.getAttribute("role")).toBe("alert");
    expect(error?.getAttribute("data-status")).toBe("error");
    expect(success?.getAttribute("role")).toBe("status");
    expect(success?.getAttribute("data-status")).toBe("success");
  });

  it("keeps the host's order and gives each message its own close button", () => {
    mount({ messages: [message({ id: "a" }), message({ id: "b", title: "Later" })] });
    flush();
    expect(items().map((item) => item.getAttribute("data-id"))).toEqual(["a", "b"]);
    for (const item of items()) {
      expect(item.querySelector("button")?.getAttribute("aria-label")).toBe("Dismiss");
    }
  });
});

describe("toast dismissal", () => {
  it("removes a message and reports it when its close button is pressed", async () => {
    const onDismiss = vi.fn();
    mount({ messages: [message()], onDismiss });
    flush();
    items()[0]?.querySelector("button")?.click();
    flush();
    // The message is dismissed at once, but its node stays for the exit so the
    // stylesheet has something to animate `[data-ending-style]` on.
    expect(items()).toHaveLength(1);
    expect(items()[0]?.getAttribute("data-state")).toBe("closed");
    expect(items()[0]?.hasAttribute("data-ending-style")).toBe(true);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledWith("one");

    await settleExit();
    expect(items()).toHaveLength(0);
  });

  it("dismisses a message through the api", async () => {
    const onDismiss = vi.fn();
    const instance = mount({ messages: [message()], onDismiss });
    flush();
    instance.api.dismiss("one");
    flush();
    expect(items()).toHaveLength(1);
    expect(items()[0]?.getAttribute("data-state")).toBe("closed");
    expect(onDismiss).toHaveBeenCalledWith("one");

    await settleExit();
    expect(items()).toHaveLength(0);
  });

  it("ignores a second dismissal of the same id", () => {
    const onDismiss = vi.fn();
    const instance = mount({ messages: [message()], onDismiss });
    flush();
    instance.api.dismiss("one");
    instance.api.dismiss("one");
    flush();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("leaves a message the host keeps sending hidden until it is re-added", async () => {
    const onDismiss = vi.fn();
    const instance = mount({ messages: [message()], onDismiss });
    flush();
    instance.api.dismiss("one");
    flush();
    // The host sending the same list back does not resurrect the message: the
    // snapshot in the document is the old one, and it is leaving.
    instance.update({ messages: [message()], onDismiss });
    flush();
    expect(items()).toHaveLength(1);
    expect(items()[0]?.getAttribute("data-state")).toBe("closed");

    await settleExit();
    expect(items()).toHaveLength(0);
    instance.update({ messages: [], onDismiss });
    flush();
    instance.update({ messages: [message()], onDismiss });
    flush();
    expect(items()).toHaveLength(1);
    expect(items()[0]?.getAttribute("data-state")).toBe("open");
  });
});

describe("toast timers", () => {
  it("schedules a message that has a duration, once, with that duration", () => {
    const { schedule, scheduled } = scheduler();
    mount({ messages: [message({ duration: 4000 })], schedule });
    flush();
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]?.ms).toBe(4000);
  });

  it("schedules nothing for a message without a duration", () => {
    const { schedule, scheduled } = scheduler();
    mount({ messages: [message()], schedule });
    flush();
    expect(scheduled).toHaveLength(0);
  });

  it("auto-dismisses when the scheduled callback runs", async () => {
    const { schedule, scheduled } = scheduler();
    const onDismiss = vi.fn();
    mount({ messages: [message({ duration: 1000 })], schedule, onDismiss });
    flush();
    scheduled[0]?.run();
    flush();
    expect(items()).toHaveLength(1);
    expect(items()[0]?.getAttribute("data-state")).toBe("closed");
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledWith("one");

    await settleExit();
    expect(items()).toHaveLength(0);
  });

  it("cancels the outstanding timer when the message is dismissed early", () => {
    const { schedule, scheduled } = scheduler();
    const onDismiss = vi.fn();
    mount({ messages: [message({ duration: 1000 })], schedule, onDismiss });
    flush();
    items()[0]?.querySelector("button")?.click();
    flush();
    expect(scheduled[0]?.cancelled).toBe(true);
    scheduled[0]?.run();
    flush();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("cancels a timer when the host removes the message", () => {
    const { schedule, scheduled } = scheduler();
    const instance = mount({ messages: [message({ duration: 1000 })], schedule });
    flush();
    instance.update({ messages: [], schedule });
    flush();
    expect(scheduled[0]?.cancelled).toBe(true);
  });

  it("cancels every timer when disposed", () => {
    const { schedule, scheduled } = scheduler();
    mount({ messages: [message({ duration: 1000 })], schedule });
    flush();
    for (const instance of instances.splice(0)) {
      instance.dispose();
    }
    expect(scheduled.every((entry) => entry.cancelled)).toBe(true);
  });

  it("schedules each new message once, not again on unrelated renders", () => {
    const { schedule, scheduled } = scheduler();
    const instance = mount({ messages: [message({ duration: 1000 })], schedule });
    flush();
    instance.update({ messages: [message({ duration: 1000 })], schedule, label: "Alerts" });
    flush();
    expect(scheduled).toHaveLength(1);
  });
});

describe("toast lifecycle", () => {
  it("removes the portalled region on dispose", () => {
    const instance = mount({ messages: [message()] });
    flush();
    expect(region()).not.toBeNull();
    instance.dispose();
    expect(region()).toBeNull();
  });
});

describe("toast naming", () => {
  it("uses dismissLabel on every close button", () => {
    mount({
      dismissLabel: "Dismiss notification",
      messages: [message({ id: "a" }), message({ id: "b", title: "Later" })],
    });
    flush();
    const buttons = items().map((item) => item.querySelector("button"));
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button?.getAttribute("aria-label")).toBe("Dismiss notification");
    }
  });

  it("keeps Dismiss as the default name", () => {
    mount({ messages: [message()] });
    flush();
    expect(items()[0]?.querySelector("button")?.getAttribute("aria-label")).toBe("Dismiss");
  });
});

describe("toast announcements", () => {
  it("announces through its own live region, never through the platform announcer", () => {
    const announcer = vi.fn();
    setAnnouncer(announcer);
    mount({ messages: [message({ title: "Saved", status: "success" })] });
    flush();
    expect(announcer).not.toHaveBeenCalled();
    expect(items()[0]?.getAttribute("role")).toBe("status");
    expect(items()[0]?.getAttribute("aria-atomic")).toBe("true");
  });
});
describe("toast pause and resume", () => {
  it("banks the remaining time on pointerenter and resumes with it on pointerleave", () => {
    let clock = 1000;
    const { schedule, scheduled } = scheduler();
    mount({
      messages: [message({ duration: 4000 })],
      schedule,
      now: () => clock,
    });
    flush();
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]?.ms).toBe(4000);

    // Half the toast's life passes under the pointer: the timer is parked with
    // ~2000ms left rather than restarted or left running.
    clock += 2000;
    region()?.dispatchEvent(new Event("pointerenter"));
    flush();
    expect(scheduled[0]?.cancelled).toBe(true);
    expect(scheduled).toHaveLength(1);

    clock += 5000;
    region()?.dispatchEvent(new Event("pointerleave"));
    flush();
    expect(scheduled).toHaveLength(2);
    expect(scheduled[1]?.ms).toBe(2000);
    expect(scheduled[1]?.cancelled).toBe(false);
  });

  it("pauses on focus inside the region and resumes when focus leaves", () => {
    let clock = 0;
    const { schedule, scheduled } = scheduler();
    mount({
      messages: [message({ duration: 3000 })],
      schedule,
      now: () => clock,
    });
    flush();

    clock += 1000;
    region()?.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    flush();
    expect(scheduled[0]?.cancelled).toBe(true);

    clock += 4000;
    region()?.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, relatedTarget: document.body }),
    );
    flush();
    expect(scheduled).toHaveLength(2);
    expect(scheduled[1]?.ms).toBe(2000);
  });

  it("keeps a paused timer paused while either pointer or focus remains", () => {
    let clock = 0;
    const { schedule, scheduled } = scheduler();
    mount({
      messages: [message({ duration: 2000 })],
      schedule,
      now: () => clock,
    });
    flush();

    region()?.dispatchEvent(new Event("pointerenter"));
    region()?.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    flush();
    region()?.dispatchEvent(new Event("pointerleave"));
    flush();
    // Focus is still inside: no resume yet.
    expect(scheduled).toHaveLength(1);

    region()?.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, relatedTarget: document.body }),
    );
    flush();
    expect(scheduled).toHaveLength(2);
  });
});

describe("toast action and progress", () => {
  it("renders an action button that reports its message id", () => {
    const onAction = vi.fn();
    mount({
      messages: [message({ id: "undo-me", title: "Deleted", action: { label: "Undo" }, duration: 5000 })],
      onAction,
    });
    flush();

    const action = items()[0]?.querySelector<HTMLElement>('[data-part="action"]');
    expect(action?.textContent).toBe("Undo");
    // An auto-dismissing action toast carries its remaining-time ring.
    expect(items()[0]?.querySelector('[data-part="timer-ring"]')).not.toBeNull();

    action?.click();
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith("undo-me");
  });

  it("renders no ring for an action toast that never dismisses itself", () => {
    mount({
      messages: [message({ id: "stay", title: "Pinned", action: { label: "Open" } })],
    });
    flush();
    expect(items()[0]?.querySelector('[data-part="timer-ring"]')).toBeNull();
  });

  it("renders a determinate progress bar clamped to 0-100", () => {
    mount({
      messages: [
        message({ id: "p1", title: "Half", progress: 0.5 }),
        message({ id: "p2", title: "Over", progress: 1.7 }),
      ],
    });
    flush();

    const bars = [...document.querySelectorAll<HTMLElement>('[role="progressbar"]')];
    expect(bars).toHaveLength(2);
    expect(bars[0]?.getAttribute("aria-valuenow")).toBe("50");
    expect(bars[1]?.getAttribute("aria-valuenow")).toBe("100");
    expect(bars[0]?.querySelector('[data-part="progress-fill"]')?.getAttribute("style")).toContain("50%");
  });
});
