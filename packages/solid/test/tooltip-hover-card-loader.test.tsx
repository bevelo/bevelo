// The tooltip, hover-card and loader wrappers on Solid's headless path.
//
// The React suite (packages/react/test/tooltip-hover-card-loader.test.tsx) is the
// fuller one, because the compound tooltip lives there; this file pins the
// Solid-specific contract:
//
// - the bubble stays in the host's tree (the view-based Solid adapter moved every
//   element into its container, and packages/solid/test/examples.test.tsx asserts
//   a mounted port has content — so portalling would be a behaviour change),
// - state and props are reactive: changing a signal updates the element in place
//   without recreating it,
// - the api is reachable through the wrapper's `ref` channel,
// - Escape, positioning and the delays go through the same core helpers React
//   uses, so the two adapters cannot disagree.
//
// @experimental — the wrappers are new on the kernel.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { PRESENCE_TIMEOUT } from "@bevelo/core";
import type { PrimitiveHoverCardApi, PrimitiveTooltipApi, Schedule } from "@bevelo/core";
import { HoverCard } from "../src/hover-card";
import { Loader } from "../src/loader";
import { Tooltip } from "../src/tooltip";

/** What the wrappers hand their `ref`: the primitive's api plus the panel. */
interface TooltipHandle {
  readonly api: PrimitiveTooltipApi;
  readonly element: HTMLElement;
}

interface HoverCardHandle {
  readonly api: PrimitiveHoverCardApi;
  readonly element: HTMLElement;
}

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

interface ManualScheduler {
  schedule: Schedule;
  jobs: { run: () => void; delay: number; cancelled: boolean }[];
  pending(): { run: () => void; delay: number; cancelled: boolean }[];
}

/** A clock the test owns: nothing runs until the test says so. */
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

/**
 * A box the wrapper's ref fills. Reading through a getter keeps TypeScript from
 * narrowing the value to the `null` it was initialised with (a plain `let`
 * assigned inside a callback stays narrowed in the test body).
 */
function holder<T>(): { get(): T | null; set(value: T | null): void } {
  let value: T | null = null;
  return {
    get: () => value,
    set: (next) => {
      value = next;
    },
  };
}

/** jsdom cannot be asked about the pointer; both overlays gate on the profile. */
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

function element(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error("no element for " + selector);
  }
  return found;
}

function anchorAt(x = 200, y = 100): HTMLButtonElement {
  const anchor = document.createElement("button");
  anchor.textContent = "Help";
  document.body.append(anchor);
  anchor.getBoundingClientRect = () => rect(x, y, 80, 20);
  return anchor;
}

function escape(): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  document.body.dispatchEvent(event);
  return event;
}

/** Waits for a closing layer's deferred `hidden` (jsdom has no animations). */
async function settleExit(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, PRESENCE_TIMEOUT + 20));
}

beforeEach(() => {
  stubPointer("mouse");
});

afterEach(() => {
  dispose?.();
  dispose = undefined;
  container?.remove();
  document.body.innerHTML = "";
  container = undefined;
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("Solid Tooltip", () => {
  it("renders a hidden role=tooltip in the host's tree, with the label and a content slot", () => {
    const view = renderView(() => <Tooltip label="Copy to clipboard" />);
    const bubble = element('[role="tooltip"]');
    expect(view.contains(bubble)).toBe(true);
    expect(bubble.getAttribute("data-slot")).toBe("tooltip-content");
    expect(bubble.textContent).toBe("Copy to clipboard");
    expect(bubble.getAttribute("data-state")).toBe("closed");
    expect(bubble.hasAttribute("hidden")).toBe(true);
    expect(bubble.hasAttribute("tabindex")).toBe(false);
    expect(bubble.querySelector('[data-slot="content"]')).not.toBeNull();
    expect(bubble.style.position).toBe("fixed");
  });

  it("opens after delayDuration through the ref and reports once", () => {
    const scheduler = manualScheduler();
    const onOpenChange = vi.fn();
    const handle = holder<TooltipHandle>();
    renderView(() => (
      <Tooltip
        label="Help"
        delayDuration={250}
        schedule={scheduler.schedule}
        onOpenChange={onOpenChange}
        ref={handle.set}
      />
    ));
    expect(handle.get()?.element).toBe(element('[role="tooltip"]'));
    handle.get()?.api.show();
    expect(scheduler.jobs[0]?.delay).toBe(250);
    expect(element('[role="tooltip"]').hasAttribute("hidden")).toBe(true);
    scheduler.jobs[0]?.run();
    expect(element('[role="tooltip"]').hasAttribute("hidden")).toBe(false);
    expect(element('[role="tooltip"]').getAttribute("data-state")).toBe("open");
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
  });

  it("closes after closeDelay", async () => {
    const scheduler = manualScheduler();
    const handle = holder<TooltipHandle>();
    renderView(() => (
      <Tooltip
        label="Help"
        defaultOpen
        schedule={scheduler.schedule}
        ref={handle.set}
      />
    ));
    handle.get()?.api.hide();
    expect(scheduler.jobs[0]?.delay).toBe(100);
    scheduler.jobs[0]?.run();
    await settleExit();
    expect(element('[role="tooltip"]').hasAttribute("hidden")).toBe(true);
  });

  it("closes on Escape and claims the key", async () => {
    renderView(() => <Tooltip label="Help" defaultOpen />);
    const event = escape();
    expect(event.defaultPrevented).toBe(true);
    expect(element('[role="tooltip"]').getAttribute("data-ending-style")).toBe("");
    await settleExit();
    expect(element('[role="tooltip"]').hasAttribute("hidden")).toBe(true);
  });

  it("leaves an outside press to the page", () => {
    renderView(() => <Tooltip label="Help" defaultOpen />);
    const press = new MouseEvent("pointerdown", {
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    document.body.dispatchEvent(press);
    expect(element('[role="tooltip"]').getAttribute("data-state")).toBe("open");
    expect(press.defaultPrevented).toBe(false);
  });

  it("follows a reactive open prop without recreating the element", () => {
    const [open, setOpen] = createSignal(false);
    renderView(() => <Tooltip label="Help" open={open()} />);
    const bubble = element('[role="tooltip"]');
    expect(bubble.hasAttribute("hidden")).toBe(true);
    setOpen(true);
    expect(element('[role="tooltip"]')).toBe(bubble);
    expect(bubble.hasAttribute("hidden")).toBe(false);
  });

  it("portals nothing: the bubble stays where the host wrote it", () => {
    const view = renderView(() => <Tooltip label="Help" />);
    expect(element('[role="tooltip"]').closest("[data-ui-layer-root]")).toBeNull();
    expect(view.contains(element('[role="tooltip"]'))).toBe(true);
  });

  it("positions against the anchor while open and forwards the host's channels", () => {
    const anchor = anchorAt();
    renderView(() => (
      <Tooltip label="Help" anchor={() => anchor} defaultOpen class="host" data-testid="bubble" />
    ));
    const bubble = element('[role="tooltip"]');
    expect(bubble.getAttribute("data-placement")).toBe("top");
    expect(bubble.style.transform).toMatch(/^translate\(/u);
    expect(bubble.classList.contains("host")).toBe(true);
    expect(bubble.getAttribute("data-testid")).toBe("bubble");
  });

  it("renders JSX children in the slot and descriptions after it", () => {
    renderView(() => (
      <Tooltip open label="Help">
        <span data-part="hint">Copy to clipboard</span>
      </Tooltip>
    ));
    expect(
      element('[role="tooltip"] [data-slot="content"] [data-part="hint"]').textContent,
    ).toBe("Copy to clipboard");
    dispose?.();
    dispose = undefined;
    document.body.innerHTML = "";

    renderView(() => <Tooltip open children={[{ tag: "strong", children: ["Bold"] }]} />);
    expect(element('[role="tooltip"] strong')?.textContent).toBe("Bold");
  });

  it("does not open on a device that cannot hover", () => {
    stubPointer("touch");
    const scheduler = manualScheduler();
    const handle = holder<TooltipHandle>();
    renderView(() => (
      <Tooltip
        label="Help"
        schedule={scheduler.schedule}
        ref={handle.set}
      />
    ));
    handle.get()?.api.show();
    expect(scheduler.jobs).toHaveLength(0);
    expect(element('[role="tooltip"]').hasAttribute("hidden")).toBe(true);
  });
});

describe("Solid HoverCard", () => {
  it("renders a hidden dialog with its label and no content while closed", () => {
    renderView(() => (
      <HoverCard label="Ada Lovelace" children={[{ tag: "p", children: ["Mathematician"] }]} />
    ));
    const panel = element('[role="dialog"]');
    expect(panel.getAttribute("data-slot")).toBe("hover-card-content");
    expect(panel.getAttribute("aria-label")).toBe("Ada Lovelace");
    expect(panel.getAttribute("data-state")).toBe("closed");
    expect(panel.hasAttribute("hidden")).toBe(true);
    expect(panel.children).toHaveLength(0);
  });

  it("renders the content while open and drops it when closed", async () => {
    const anchor = anchorAt();
    const scheduler = manualScheduler();
    const handle = holder<HoverCardHandle>();
    renderView(() => (
      <HoverCard
        label="Ada"
        anchor={() => anchor}
        schedule={scheduler.schedule}
        children={[{ tag: "strong", children: ["Mathematician"] }]}
        ref={handle.set}
      />
    ));
    handle.get()?.api.show();
    expect(scheduler.jobs[0]?.delay).toBe(300);
    scheduler.jobs[0]?.run();
    const panel = element('[role="dialog"]');
    expect(panel.hasAttribute("hidden")).toBe(false);
    expect(panel.textContent).toBe("Mathematician");
    expect(panel.getAttribute("data-placement")).toBe("bottom");

    handle.get()?.api.close();
    await settleExit();
    expect(panel.hasAttribute("hidden")).toBe(true);
    expect(panel.children).toHaveLength(0);
    expect(panel.hasAttribute("data-placement")).toBe(false);
  });

  it("is controlled by its open prop and reports the gesture", () => {
    const onOpenChange = vi.fn();
    const scheduler = manualScheduler();
    const handle = holder<HoverCardHandle>();
    renderView(() => (
      <HoverCard
        open={false}
        label="Ada"
        schedule={scheduler.schedule}
        onOpenChange={onOpenChange}
        ref={handle.set}
      />
    ));
    handle.get()?.api.show();
    scheduler.jobs[0]?.run();
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(element('[role="dialog"]').hasAttribute("hidden")).toBe(true);
  });

  it("closes on Escape", async () => {
    renderView(() => <HoverCard label="Ada" defaultOpen />);
    expect(element('[role="dialog"]').hasAttribute("hidden")).toBe(false);
    const event = escape();
    expect(event.defaultPrevented).toBe(true);
    await settleExit();
    expect(element('[role="dialog"]').hasAttribute("hidden")).toBe(true);
  });
});

describe("Solid Loader", () => {
  it("mounts idle, forwards the host's channels and keeps the live region", () => {
    renderView(() => <Loader class="host" data-testid="loader" />);
    const root = element('[data-slot="loader"]');
    expect(root.getAttribute("data-state")).toBe("idle");
    expect(root.hasAttribute("data-visible")).toBe(false);
    expect(root.classList.contains("host")).toBe(true);
    expect(root.getAttribute("data-testid")).toBe("loader");
    const status = element('[data-slot="loader-status"]');
    expect(status.getAttribute("role")).toBe("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.textContent).toBe("");
    expect(document.querySelector('[data-slot="spinner"]')).toBeNull();
  });

  it("waits the delay, paints the spinner and label, and reports once", () => {
    const scheduler = manualScheduler();
    const onVisibleChange = vi.fn();
    renderView(() => (
      <Loader
        loading
        label="Saving"
        delay={300}
        schedule={scheduler.schedule}
        onVisibleChange={onVisibleChange}
      />
    ));
    const root = element('[data-slot="loader"]');
    expect(root.getAttribute("data-state")).toBe("waiting");
    expect(scheduler.jobs[0]?.delay).toBe(300);
    scheduler.jobs[0]?.run();
    expect(root.getAttribute("data-state")).toBe("shown");
    expect(root.hasAttribute("data-visible")).toBe(true);
    expect(element('[data-slot="spinner"]')).not.toBeNull();
    expect(element('[data-slot="loader-label"]').textContent).toBe("Saving");
    expect(onVisibleChange).toHaveBeenCalledTimes(1);
    expect(onVisibleChange).toHaveBeenLastCalledWith(true);
  });

  it("calls the wait off when loading turns false and re-arms when it returns", () => {
    const scheduler = manualScheduler();
    const onVisibleChange = vi.fn();
    const [loading, setLoading] = createSignal(true);
    renderView(() => (
      <Loader loading={loading()} schedule={scheduler.schedule} onVisibleChange={onVisibleChange} />
    ));
    expect(scheduler.pending()).toHaveLength(1);
    setLoading(false);
    expect(scheduler.jobs[0]?.cancelled).toBe(true);
    expect(element('[data-slot="loader"]').getAttribute("data-state")).toBe("idle");
    expect(onVisibleChange).not.toHaveBeenCalled();
    setLoading(true);
    expect(scheduler.pending()).toHaveLength(1);
    expect(element('[data-slot="loader"]').getAttribute("data-state")).toBe("waiting");
  });

  it("keeps the minimum visible time after it paints", () => {
    let clock = 1_000;
    const scheduler = manualScheduler();
    const [loading, setLoading] = createSignal(true);
    renderView(() => (
      <Loader
        loading={loading()}
        delay={0}
        minDuration={500}
        now={() => clock}
        schedule={scheduler.schedule}
      />
    ));
    expect(element('[data-slot="loader"]').getAttribute("data-state")).toBe("shown");
    clock += 100;
    setLoading(false);
    expect(element('[data-slot="loader"]').getAttribute("data-state")).toBe("shown");
    expect(scheduler.jobs[0]?.delay).toBe(400);
    scheduler.jobs[0]?.run();
    expect(element('[data-slot="loader"]').getAttribute("data-state")).toBe("idle");
  });

  it("drops the label part when the host asks for no words", () => {
    renderView(() => <Loader loading delay={0} label="" />);
    expect(element('[data-slot="loader"]').getAttribute("data-state")).toBe("shown");
    expect(document.querySelector('[data-slot="loader-label"]')).toBeNull();
    expect(element('[data-slot="spinner"]')).not.toBeNull();
  });
});
