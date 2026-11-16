import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { hoverCard } from "../src/components/hover-card";
import type { Schedule } from "../src/components/tooltip";
import { flush } from "../src/signal";

type Options = Parameters<typeof hoverCard>[0];
type Instance = ReturnType<typeof hoverCard>;

const settle = () => flush();

let instances: Instance[] = [];

function mount(options: Options = {}): Instance {
  const instance = hoverCard(options);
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
 * jsdom cannot be asked about the pointer, and the card is gated on the platform
 * foundation's input profile, so a test states the device it means: a mouse is
 * the ordinary case, "touch" a coarse pointer that cannot hover.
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

function anchorAt(x = 200, y = 100): HTMLAnchorElement {
  const anchor = document.createElement("a");
  anchor.href = "#profile";
  anchor.textContent = "Ada";
  document.body.append(anchor);
  anchor.getBoundingClientRect = () => rect(x, y, 80, 20);
  return anchor;
}

interface ManualScheduler {
  schedule: Schedule;
  jobs: { run: () => void; delay: number; cancelled: boolean }[];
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
  document.documentElement.style.overflow = "";
  window.innerWidth = 1024;
  window.innerHeight = 768;
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("hover-card rendering", () => {
  it("renders a hidden dialog panel with its label and no content while closed", () => {
    const instance = mount({
      label: "Ada Lovelace",
      children: [{ tag: "p", children: ["Mathematician"] }],
    });
    const panel = instance.element;
    expect(panel.tagName).toBe("DIV");
    expect(panel.getAttribute("role")).toBe("dialog");
    expect(panel.getAttribute("aria-label")).toBe("Ada Lovelace");
    expect(panel.getAttribute("data-state")).toBe("closed");
    expect(panel.hasAttribute("hidden")).toBe(true);
    expect(panel.children).toHaveLength(0);
    expect(panel.getAttribute("aria-modal")).toBeNull();
    expect(instance.api.isOpen()).toBe(false);
  });

  it("renders the content and a placement when open, and clears the placement on close", () => {
    const anchor = anchorAt();
    const instance = mount({ label: "Ada", anchor: () => anchor });
    const panel = instance.element;
    panel.getBoundingClientRect = () => rect(0, 0, 100, 80);

    instance.update({
      label: "Ada",
      anchor: () => anchor,
      open: true,
      children: [{ tag: "strong", children: ["Mathematician"] }],
    });
    settle();
    expect(panel.getAttribute("data-state")).toBe("open");
    expect(panel.hasAttribute("hidden")).toBe(false);
    expect(panel.textContent).toBe("Mathematician");
    expect(panel.getAttribute("data-placement")).toBe("bottom");
    // 200 + (80 - 100) / 2 = 190, 100 + 20 + 8 = 128.
    expect(panel.style.transform).toBe("translate(190px, 128px)");

    instance.update({ label: "Ada", anchor: () => anchor, open: false });
    settle();
    expect(panel.hasAttribute("data-placement")).toBe(false);
    expect(panel.children).toHaveLength(0);
  });
});

describe("hover-card delays", () => {
  it("waits openDelay before opening and reports once", () => {
    const scheduler = manualScheduler();
    const onOpenChange = vi.fn();
    const instance = mount({ label: "Ada", schedule: scheduler.schedule, onOpenChange });
    instance.api.show();
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    expect(scheduler.jobs[0]?.delay).toBe(300);
    expect(onOpenChange).not.toHaveBeenCalled();

    scheduler.jobs[0]?.run();
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("open");
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
  });

  it("waits closeDelay before closing and reports once", () => {
    const scheduler = manualScheduler();
    const onOpenChange = vi.fn();
    const instance = mount({
      label: "Ada",
      defaultOpen: true,
      schedule: scheduler.schedule,
      onOpenChange,
    });
    instance.api.hide();
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("open");
    expect(scheduler.jobs[0]?.delay).toBe(150);
    scheduler.jobs[0]?.run();
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("honours custom delays", () => {
    const scheduler = manualScheduler();
    const instance = mount({
      label: "Ada",
      schedule: scheduler.schedule,
      openDelay: 30,
      closeDelay: 40,
    });
    instance.api.show();
    expect(scheduler.jobs[0]?.delay).toBe(30);
    scheduler.jobs[0]?.run();
    settle();
    instance.api.hide();
    expect(scheduler.jobs[1]?.delay).toBe(40);
  });

  it("cancels a pending open when hide() arrives first", () => {
    const scheduler = manualScheduler();
    const instance = mount({ label: "Ada", schedule: scheduler.schedule });
    instance.api.show();
    instance.api.hide();
    expect(scheduler.jobs[0]?.cancelled).toBe(true);
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });

  it("cancels a pending close when show() arrives again", () => {
    const scheduler = manualScheduler();
    const instance = mount({ label: "Ada", defaultOpen: true, schedule: scheduler.schedule });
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
      label: "Ada",
      defaultOpen: true,
      schedule: scheduler.schedule,
      onOpenChange,
    });
    instance.api.show();
    expect(scheduler.jobs).toHaveLength(0);
    expect(onOpenChange).not.toHaveBeenCalled();

    const closed = mount({ label: "Other", schedule: scheduler.schedule });
    closed.api.hide();
    expect(scheduler.jobs).toHaveLength(0);
    expect(closed.element.getAttribute("data-state")).toBe("closed");
  });
});

describe("hover-card input profile", () => {
  it("does not open on a device that cannot hover", () => {
    stubPointer("touch");
    const scheduler = manualScheduler();
    const onOpenChange = vi.fn();
    const instance = mount({ label: "Ada", schedule: scheduler.schedule, onOpenChange });
    instance.api.show();
    settle();
    // A card opened by a hover needs a hover to leave by; on a coarse pointer
    // with no trackpad there is none, so show() schedules nothing.
    expect(scheduler.jobs).toHaveLength(0);
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("still follows a controlled open on a device that cannot hover", () => {
    stubPointer("touch");
    const instance = mount({ label: "Ada", open: false });
    instance.update({ label: "Ada", open: true });
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("open");
  });
});

describe("hover-card dismissal and focus", () => {
  it("closes on Escape immediately and claims the key", () => {
    const scheduler = manualScheduler();
    const onOpenChange = vi.fn();
    const instance = mount({
      label: "Ada",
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

  it("leaves an outside press to the page", () => {
    const instance = mount({ label: "Ada", defaultOpen: true });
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

  it("never takes focus, never traps it and never makes the page inert", () => {
    const anchor = anchorAt();
    anchor.focus();
    const instance = mount({
      label: "Ada",
      defaultOpen: true,
      anchor: () => anchor,
      children: [
        { tag: "button", children: ["Follow"] },
        { tag: "button", children: ["Message"] },
      ],
    });
    settle();
    expect(document.activeElement).toBe(anchor);
    expect(instance.element.hasAttribute("tabindex")).toBe(false);
    expect(anchor.hasAttribute("inert")).toBe(false);
    expect(document.documentElement.style.overflow).toBe("");
    // Tab is not intercepted: the page keeps its normal order.
    const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});

describe("hover-card positioning and lifecycle", () => {
  it("follows a placement change", () => {
    const anchor = anchorAt();
    const instance = mount({ label: "Ada", anchor: () => anchor, open: true });
    const panel = instance.element;
    panel.getBoundingClientRect = () => rect(0, 0, 100, 30);
    settle();
    expect(panel.getAttribute("data-placement")).toBe("bottom");

    instance.update({ label: "Ada", anchor: () => anchor, open: true, placement: "right" });
    settle();
    // 200 + 80 + 8 = 288, 100 + (20 - 30) / 2 = 95.
    expect(panel.getAttribute("data-placement")).toBe("right");
    expect(panel.style.transform).toBe("translate(288px, 95px)");
  });

  it("positions against a new anchor through update", () => {
    const first = anchorAt(200, 100);
    const instance = mount({ label: "Ada", anchor: () => first, open: true });
    const panel = instance.element;
    panel.getBoundingClientRect = () => rect(0, 0, 100, 30);
    settle();
    const second = anchorAt(10, 300);
    instance.update({ label: "Ada", anchor: () => second, open: true });
    settle();
    // Centred on the second anchor: 10 + (80 - 100) / 2 = 0, shifted to the
    // padding of 8; below it: 300 + 20 + 8 = 328.
    expect(panel.style.transform).toBe("translate(8px, 328px)");
  });

  it("cancels pending delays on dispose and stops responding", () => {
    const scheduler = manualScheduler();
    const instance = mount({ label: "Ada", schedule: scheduler.schedule });
    instance.api.show();
    instance.dispose();
    expect(scheduler.jobs[0]?.cancelled).toBe(true);
    scheduler.jobs[0]?.run();
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });

  it("uses the default setTimeout scheduler when none is injected", async () => {
    const instance = mount({ label: "Ada", openDelay: 0 });
    instance.api.show();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    await new Promise((resolve) => setTimeout(resolve, 5));
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("open");
  });
});
