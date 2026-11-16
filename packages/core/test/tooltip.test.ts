import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { tooltip } from "../src/components/tooltip";
import type { Schedule } from "../src/components/tooltip";
import { flush } from "../src/signal";

type Options = Parameters<typeof tooltip>[0];
type Instance = ReturnType<typeof tooltip>;

const settle = () => flush();

let instances: Instance[] = [];

function mount(options: Options = {}): Instance {
  const instance = tooltip(options);
  instances.push(instance);
  return instance;
}

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return {
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({}),
  } as DOMRect;
}

/**
 * jsdom cannot be asked about the pointer, and the tooltip gates hover on the
 * platform foundation's input profile, so a test states the device it means. A
 * mouse is the ordinary case; "touch" is a coarse pointer that cannot hover.
 */
function stubPointer(kind: "mouse" | "touch"): void {
  const mouse = kind === "mouse";
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: mouse
        ? query.includes("hover") || query.includes("pointer: fine")
        : query.includes("pointer: coarse"),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

function anchorAt(x = 200, y = 100): HTMLButtonElement {
  const anchor = document.createElement("button");
  anchor.textContent = "Help";
  document.body.append(anchor);
  anchor.getBoundingClientRect = () => rect(x, y, 80, 20);
  return anchor;
}

interface ManualScheduler {
  schedule: Schedule;
  jobs: { run: () => void; delay: number; cancelled: boolean }[];
  pending: () => { run: () => void; delay: number; cancelled: boolean }[];
}

function manualScheduler(): ManualScheduler {
  const jobs: { run: () => void; delay: number; cancelled: boolean }[] = [];
  return {
    jobs,
    schedule(run, delay) {
      const job = { run, delay, cancelled: false };
      jobs.push(job);
      return {
        cancel() {
          job.cancelled = true;
        },
      };
    },
    pending() {
      return jobs.filter((job) => !job.cancelled);
    },
  };
}

function escape(): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  document.body.dispatchEvent(event);
  return event;
}

beforeEach(() => {
  stubPointer("mouse");
});

afterEach(() => {
  for (const instance of instances) {
    instance.dispose();
  }
  instances = [];
  document.body.innerHTML = "";
  window.innerWidth = 1024;
  window.innerHeight = 768;
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("tooltip rendering", () => {
  it("renders a content slot in the bubble", () => {
    const instance = mount({ label: "Help" });
    const slot = instance.element.querySelector("[data-slot=content]");
    expect(slot).toBeInstanceOf(HTMLElement);
    expect(instance.slots?.content).toBe(slot);
  });

  it("renders a hidden role=tooltip with its text and a generated id", () => {
    const instance = mount({ label: "Copy to clipboard" });
    const panel = instance.element;
    expect(panel.tagName).toBe("DIV");
    expect(panel.getAttribute("role")).toBe("tooltip");
    expect(panel.textContent).toBe("Copy to clipboard");
    expect(panel.getAttribute("data-state")).toBe("closed");
    expect(panel.hasAttribute("hidden")).toBe(true);
    // One id format for every component that owns ids (see core/src/id.ts): the
    // generated value names the component it belongs to.
    expect(panel.id).toMatch(/^ui-kit-tooltip-\d+$/);
    // A description is never a tab stop.
    expect(panel.hasAttribute("tabindex")).toBe(false);
    expect(instance.api.isOpen()).toBe(false);
  });

  it("uses the host id", () => {
    const instance = mount({ label: "Help", id: "help-bubble" });
    expect(instance.element.id).toBe("help-bubble");
  });

  it("renders the label and a placement when opened", () => {
    const anchor = anchorAt();
    const instance = mount({ label: "Help", anchor: () => anchor });
    instance.element.getBoundingClientRect = () => rect(0, 0, 120, 30);
    instance.update({ label: "Help", open: true, anchor: () => anchor });
    settle();
    const panel = instance.element;
    expect(panel.getAttribute("data-state")).toBe("open");
    expect(panel.hasAttribute("hidden")).toBe(false);
    // 200 + (80 - 120) / 2 = 180, 100 - 30 - 8 = 62.
    expect(panel.getAttribute("data-placement")).toBe("top");
    expect(panel.style.transform).toBe("translate(180px, 62px)");
  });
});

describe("tooltip delays", () => {
  it("waits delayDuration before opening and reports once", () => {
    const scheduler = manualScheduler();
    const onOpenChange = vi.fn();
    const instance = mount({ label: "Help", schedule: scheduler.schedule, onOpenChange });
    instance.api.show();
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    expect(scheduler.jobs).toHaveLength(1);
    expect(scheduler.jobs[0]?.delay).toBe(400);
    expect(onOpenChange).not.toHaveBeenCalled();

    scheduler.jobs[0]?.run();
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("open");
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
  });

  it("waits closeDelay before closing", () => {
    const scheduler = manualScheduler();
    const onOpenChange = vi.fn();
    const instance = mount({
      label: "Help",
      defaultOpen: true,
      schedule: scheduler.schedule,
      onOpenChange,
    });
    instance.api.hide();
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("open");
    expect(scheduler.jobs[0]?.delay).toBe(100);
    scheduler.jobs[0]?.run();
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("honours custom delay durations", () => {
    const scheduler = manualScheduler();
    const instance = mount({
      label: "Help",
      schedule: scheduler.schedule,
      delayDuration: 50,
      closeDelay: 75,
    });
    instance.api.show();
    expect(scheduler.jobs[0]?.delay).toBe(50);
    scheduler.jobs[0]?.run();
    settle();
    instance.api.hide();
    expect(scheduler.jobs[1]?.delay).toBe(75);
  });

  it("cancels a pending open when hide() arrives first", () => {
    const scheduler = manualScheduler();
    const instance = mount({ label: "Help", schedule: scheduler.schedule });
    instance.api.show();
    instance.api.hide();
    expect(scheduler.jobs[0]?.cancelled).toBe(true);
    expect(scheduler.pending()).toHaveLength(0);
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });

  it("cancels a pending close when show() arrives again", () => {
    const scheduler = manualScheduler();
    const instance = mount({ label: "Help", defaultOpen: true, schedule: scheduler.schedule });
    instance.api.hide();
    instance.api.show();
    expect(scheduler.jobs[0]?.cancelled).toBe(true);
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("open");
  });

  it("does nothing when shown twice or hidden while closed", () => {
    const scheduler = manualScheduler();
    const onOpenChange = vi.fn();
    const instance = mount({
      label: "Help",
      defaultOpen: true,
      schedule: scheduler.schedule,
      onOpenChange,
    });
    instance.api.show();
    settle();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(scheduler.jobs).toHaveLength(0);

    const closed = mount({ label: "Other", schedule: scheduler.schedule });
    closed.api.hide();
    expect(scheduler.jobs).toHaveLength(0);
    expect(closed.element.getAttribute("data-state")).toBe("closed");
  });
});

describe("tooltip input profile", () => {
  it("does not open on a device that cannot hover", () => {
    stubPointer("touch");
    const scheduler = manualScheduler();
    const onOpenChange = vi.fn();
    const instance = mount({ label: "Help", schedule: scheduler.schedule, onOpenChange });
    instance.api.show();
    settle();
    // Nothing was scheduled: show() is the hover entry point, and there is no
    // hover on this device to enter with. A bubble the pointer opened could
    // never be closed by that pointer leaving.
    expect(scheduler.jobs).toHaveLength(0);
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("still follows a controlled open on a device that cannot hover", () => {
    stubPointer("touch");
    const instance = mount({ label: "Help", open: false });
    instance.update({ label: "Help", open: true });
    settle();
    // The host's value is the truth: a long-press sheet or a keyboard-only
    // client opens the tooltip itself, and the component does not overrule it.
    expect(instance.element.getAttribute("data-state")).toBe("open");
  });
});

describe("tooltip dismissal and focus", () => {
  it("closes on Escape immediately, ignoring the close delay", () => {
    const scheduler = manualScheduler();
    const onOpenChange = vi.fn();
    const instance = mount({
      label: "Help",
      defaultOpen: true,
      schedule: scheduler.schedule,
      onOpenChange,
    });
    const event = escape();
    settle();
    expect(event.defaultPrevented).toBe(true);
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(scheduler.jobs).toHaveLength(0);
  });

  it("does not treat an outside press as its own dismissal", () => {
    const instance = mount({ label: "Help", defaultOpen: true });
    const event = new PointerEvent("pointerdown", {
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    document.body.dispatchEvent(event);
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("open");
    expect(event.defaultPrevented).toBe(false);
  });

  it("never takes focus and never makes the page inert", () => {
    const anchor = anchorAt();
    anchor.focus();
    const instance = mount({ label: "Help", defaultOpen: true, anchor: () => anchor });
    settle();
    expect(document.activeElement).toBe(anchor);
    expect(instance.element.hasAttribute("tabindex")).toBe(false);
    expect(anchor.hasAttribute("inert")).toBe(false);
    expect(document.documentElement.style.overflow).toBe("");
  });
});

describe("tooltip positioning and lifecycle", () => {
  it("repositions when the placement prop changes", () => {
    const anchor = anchorAt();
    const instance = mount({ label: "Help", anchor: () => anchor });
    const panel = instance.element;
    panel.getBoundingClientRect = () => rect(0, 0, 100, 40);
    panel.style.position = "fixed";

    instance.update({ label: "Help", anchor: () => anchor, open: true });
    settle();
    expect(panel.getAttribute("data-placement")).toBe("top");
    expect(panel.style.transform).toBe("translate(190px, 52px)");

    instance.update({ label: "Help", anchor: () => anchor, open: true, placement: "bottom" });
    settle();
    expect(panel.getAttribute("data-placement")).toBe("bottom");
    expect(panel.style.transform).toBe("translate(190px, 128px)");
  });

  it("clears the placement when the anchor disappears", () => {
    const anchor = anchorAt();
    const instance = mount({ label: "Help", defaultOpen: true, anchor: () => anchor });
    settle();
    expect(instance.element.hasAttribute("data-placement")).toBe(true);
    instance.update({ label: "Help", defaultOpen: true, anchor: () => undefined });
    settle();
    expect(instance.element.hasAttribute("data-placement")).toBe(false);
  });

  it("cancels pending delays on dispose and stops responding", () => {
    const scheduler = manualScheduler();
    const instance = mount({ label: "Help", schedule: scheduler.schedule });
    instance.api.show();
    instance.dispose();
    const job = scheduler.jobs[0];
    expect(job?.cancelled).toBe(true);
    job?.run();
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });

  it("uses the default setTimeout scheduler when none is injected", async () => {
    const instance = mount({ label: "Help", delayDuration: 0 });
    instance.api.show();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    await new Promise((resolve) => setTimeout(resolve, 5));
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("open");
  });
});
