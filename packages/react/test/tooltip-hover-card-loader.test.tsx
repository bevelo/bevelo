// The tooltip, hover-card and loader wrappers on the headless adapter.
//
// These three are the overlay kernel and its clock consumers, so the tests are
// about the seam between the primitive and the element:
//
// - the markup the primitive claims (role, data-slot, hidden, data-state, id),
// - the portalled bubble and its position binding,
// - the delays running on the host's clock, through the controller's show/hide,
// - Escape closing immediately (and claiming the key), an outside press not
//   closing anything,
// - the content channels (`children` as JSX into the slot, `Child[]` after it),
// - the loader's live region and minimum visible time.
//
// The tooltip's compound surface (./compound/tooltip) has its own suite
// (compound-overlays.test.tsx), which imports the package barrel and is run
// separately from this file.
//
// @experimental — the wrappers are new on the kernel.

import { act, createRef } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { PRESENCE_TIMEOUT } from "@bevelo/core";
import type { Schedule } from "@bevelo/core";
import { HoverCard, createHoverCardController } from "../src/hover-card";
import { Loader } from "../src/loader";
import { Tooltip, createTooltipController } from "../src/tooltip";
import {
  Tooltip as CompoundTooltip,
  TooltipContent,
  TooltipTrigger,
} from "../src/compound/tooltip";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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
 * jsdom cannot be asked about the pointer, and both hover overlays gate their
 * affordance on the platform foundation's input profile. A mouse is the ordinary
 * case; "touch" is a coarse pointer that cannot hover.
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

let container: HTMLDivElement | undefined;
let active: { unmount(): void } | undefined;

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  const view = {
    container,
    async rerender(next: ReactNode) {
      await act(async () => {
        root.render(next);
      });
      await settle();
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
      if (active === view) {
        active = undefined;
      }
    },
  };
  active = view;
  return view;
}

/** The element the primitive rendered, wherever the layer root put it. */
function element(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error("no element for " + selector);
  }
  return found;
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

function anchorAt(x = 200, y = 100): HTMLButtonElement {
  const anchor = document.createElement("button");
  anchor.textContent = "Help";
  document.body.append(anchor);
  anchor.getBoundingClientRect = () => rect(x, y, 80, 20);
  return anchor;
}

async function elapse(job: { run: () => void }): Promise<void> {
  await act(async () => {
    job.run();
  });
  await settle();
}

/** Waits for a closing layer's deferred `hidden` (jsdom has no animations). */
async function settleExit(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, PRESENCE_TIMEOUT + 20));
  });
  await settle();
}

async function escape(): Promise<KeyboardEvent> {
  const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  await act(async () => {
    document.body.dispatchEvent(event);
  });
  await settle();
  return event;
}

beforeEach(() => {
  stubPointer("mouse");
});

afterEach(() => {
  // A failed assertion skips the test's own unmount; without this, the layer
  // root is re-appended on the next test and the stale bubble answers the query.
  active?.unmount();
  active = undefined;
  document.body.innerHTML = "";
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("Tooltip", () => {
  it("renders a hidden role=tooltip with the label, a content slot and no tab stop", () => {
    const view = render(<Tooltip label="Copy to clipboard" />);
    const bubble = element('[role="tooltip"]');
    expect(bubble.getAttribute("data-slot")).toBe("tooltip-content");
    expect(bubble.textContent).toBe("Copy to clipboard");
    expect(bubble.getAttribute("data-state")).toBe("closed");
    expect(bubble.hasAttribute("hidden")).toBe(true);
    expect(bubble.id).toMatch(/^ui-kit-tooltip-/u);
    expect(bubble.hasAttribute("tabindex")).toBe(false);
    expect(bubble.querySelector('[data-slot="content"]')).not.toBeNull();
    view.unmount();
  });

  it("server-renders the bubble inline, without a portal or a DOM read", () => {
    // The examples' SSR gate mounts every example on the server; the bubble has
    // to be in the response (the layer root cannot be reached there) and the
    // hover gate must not touch a document that does not exist.
    const html = renderToString(<Tooltip label="Help" defaultOpen />);
    expect(html).toContain('role="tooltip"');
    expect(html).toContain("Help");
    expect(html).toContain("data-state=\"open\"");
  });

  it("portals the bubble into the layer root, not the host's container", () => {
    const view = render(<Tooltip label="Help" />);
    const bubble = element('[role="tooltip"]');
    expect(bubble.closest("[data-ui-layer-root]")).not.toBeNull();
    expect(view.container.contains(bubble)).toBe(false);
    view.unmount();
  });

  it("opens after delayDuration through the controller and reports once", async () => {
    const scheduler = manualScheduler();
    const onOpenChange = vi.fn();
    const ref = createRef<HTMLElement>();
    const controller = createTooltipController();
    const view = render(
      <Tooltip
        ref={ref} controller={controller}
        label="Help"
        delayDuration={250}
        schedule={scheduler.schedule}
        onOpenChange={onOpenChange}
      />,
    );
    expect(ref.current).toBe(element('[role="tooltip"]'));
    act(() => controller.show());
    expect(scheduler.jobs[0]?.delay).toBe(250);
    expect(element('[role="tooltip"]').hasAttribute("hidden")).toBe(true);
    await elapse(scheduler.jobs[0] as { run: () => void });
    expect(element('[role="tooltip"]').hasAttribute("hidden")).toBe(false);
    expect(element('[role="tooltip"]').getAttribute("data-state")).toBe("open");
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    view.unmount();
  });

  it("closes after closeDelay", async () => {
    const scheduler = manualScheduler();
    const ref = createRef<HTMLElement>();
    const controller = createTooltipController();
    const view = render(
      <Tooltip ref={ref} controller={controller} label="Help" defaultOpen schedule={scheduler.schedule} />,
    );
    expect(element('[role="tooltip"]').hasAttribute("hidden")).toBe(false);
    act(() => controller.hide());
    expect(scheduler.jobs[0]?.delay).toBe(100);
    await elapse(scheduler.jobs[0] as { run: () => void });
    await settleExit();
    expect(element('[role="tooltip"]').hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("closes on Escape immediately and claims the key", async () => {
    const view = render(<Tooltip label="Help" defaultOpen />);
    expect(element('[role="tooltip"]').hasAttribute("hidden")).toBe(false);
    const event = await escape();
    expect(event.defaultPrevented).toBe(true);
    // The close starts the exit: the stylesheet gets its hook and the bubble is
    // out of the accessibility tree before the deferred `hidden`.
    expect(element('[role="tooltip"]').getAttribute("data-ending-style")).toBe("");
    expect(element('[role="tooltip"]').hasAttribute("inert")).toBe(true);
    await settleExit();
    expect(element('[role="tooltip"]').hasAttribute("hidden")).toBe(true);
    expect(element('[role="tooltip"]').hasAttribute("data-ending-style")).toBe(false);
    view.unmount();
  });

  it("does not treat an outside press as its own dismissal", async () => {
    const view = render(<Tooltip label="Help" defaultOpen />);
    // jsdom has no PointerEvent; a mouse event carries the fields the dismissal
    // reads (target, defaultPrevented, cancelable).
    const event = new MouseEvent("pointerdown", {
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    await act(async () => {
      document.body.dispatchEvent(event);
    });
    await settle();
    expect(element('[role="tooltip"]').getAttribute("data-state")).toBe("open");
    expect(event.defaultPrevented).toBe(false);
    view.unmount();
  });

  it("positions against the anchor while open", async () => {
    const anchor = anchorAt();
    const view = render(<Tooltip label="Help" anchor={() => anchor} defaultOpen />);
    const bubble = element('[role="tooltip"]');
    expect(bubble.getAttribute("data-placement")).toBe("top");
    expect(bubble.style.transform).toMatch(/^translate\(/u);
    expect(bubble.style.position).toBe("fixed");
    view.unmount();
  });

  it("renders JSX children in the content slot and descriptions after it", () => {
    const jsx = render(
      <Tooltip open label="Help">
        <span data-part="hint">Copy to clipboard</span>
      </Tooltip>,
    );
    expect(
      element('[role="tooltip"] [data-slot="content"] [data-part="hint"]').textContent,
    ).toBe("Copy to clipboard");
    jsx.unmount();

    const described = render(
      <Tooltip open children={[{ tag: "strong", children: ["Bold"] }]} />,
    );
    expect(element('[role="tooltip"] strong')?.textContent).toBe("Bold");
    described.unmount();
  });

  it("takes a string child as the description channel without re-rendering forever", () => {
    // A string is the description channel, and the wrapper must not hand the
    // kernel a freshly wrapped array on every render: that would read as an
    // option change and loop (the bug this test exists for).
    const view = render(<Tooltip open label="Help">Hello</Tooltip>);
    expect(element('[role="tooltip"]').textContent).toBe("Hello");
    view.unmount();
  });

  it("forwards className and data-* onto the bubble", () => {
    const view = render(<Tooltip label="Help" className="host" data-testid="bubble" />);
    const bubble = element('[role="tooltip"]');
    expect(bubble.classList.contains("host")).toBe(true);
    expect(bubble.getAttribute("data-testid")).toBe("bubble");
    view.unmount();
  });

  it("cancels a pending delay when it unmounts", () => {
    const scheduler = manualScheduler();
    const ref = createRef<HTMLElement>();
    const controller = createTooltipController();
    const view = render(<Tooltip ref={ref} controller={controller} label="Help" schedule={scheduler.schedule} />);
    act(() => controller.show());
    expect(scheduler.pending()).toHaveLength(1);
    view.unmount();
    expect(scheduler.jobs[0]?.cancelled).toBe(true);
  });

  it("does not open on a device that cannot hover", () => {
    stubPointer("touch");
    const scheduler = manualScheduler();
    const ref = createRef<HTMLElement>();
    const controller = createTooltipController();
    const view = render(<Tooltip ref={ref} controller={controller} label="Help" schedule={scheduler.schedule} />);
    act(() => controller.show());
    expect(scheduler.jobs).toHaveLength(0);
    expect(element('[role="tooltip"]').hasAttribute("hidden")).toBe(true);
    view.unmount();
  });
});

describe("Tooltip (compound)", () => {
  it("clones the host's trigger and describes it with the bubble while open", async () => {
    const scheduler = manualScheduler();
    const view = render(
      <CompoundTooltip
        content="Copy to clipboard"
        delayDuration={250}
        schedule={scheduler.schedule}
      >
        <TooltipTrigger>
          <button data-trigger="" className="host">
            Copy
          </button>
        </TooltipTrigger>
      </CompoundTooltip>,
    );
    const trigger = element("[data-trigger]");
    expect(trigger.className).toBe("host");
    expect(trigger.getAttribute("aria-describedby")).toBeNull();
    expect(element('[role="tooltip"]').textContent).toBe("Copy to clipboard");
    expect(element('[role="tooltip"]').hasAttribute("hidden")).toBe(true);

    await act(async () => {
      trigger.dispatchEvent(new Event("pointerenter"));
    });
    await settle();
    expect(scheduler.jobs[0]?.delay).toBe(250);
    await elapse(scheduler.jobs[0] as { run: () => void });
    const bubble = element('[role="tooltip"]');
    expect(bubble.hasAttribute("hidden")).toBe(false);
    expect(trigger.getAttribute("aria-describedby")).toBe(bubble.id);
    view.unmount();
  });

  it("still follows the host's open value when the gesture asks for the other one", async () => {
    const onOpenChange = vi.fn();
    const ref = createRef<HTMLElement>();
    const controller = createTooltipController();
    const scheduler = manualScheduler();
    const view = render(
      <Tooltip
        ref={ref} controller={controller}
        open={false}
        label="Help"
        schedule={scheduler.schedule}
        onOpenChange={onOpenChange}
      />,
    );
    act(() => controller.show());
    await elapse(scheduler.jobs[0] as { run: () => void });
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(element('[role="tooltip"]').hasAttribute("hidden")).toBe(true);

    await view.rerender(
      <Tooltip
        ref={ref} controller={controller}
        open
        label="Help"
        schedule={scheduler.schedule}
        onOpenChange={onOpenChange}
      />,
    );
    expect(element('[role="tooltip"]').hasAttribute("hidden")).toBe(false);
    view.unmount();
  });

  it("renders JSX content in the bubble", async () => {
    const view = render(
      <CompoundTooltip defaultOpen>
        <TooltipTrigger>
          <button data-trigger="" />
        </TooltipTrigger>
        <TooltipContent>
          <strong>Copy</strong> to clipboard
        </TooltipContent>
      </CompoundTooltip>,
    );
    await settle();
    const bubble = element('[role="tooltip"]');
    expect(bubble.querySelector("strong")?.textContent).toBe("Copy");
    expect(bubble.textContent).toBe("Copy to clipboard");
    view.unmount();
  });

  it("opens from a focused trigger", async () => {
    const scheduler = manualScheduler();
    const view = render(
      <CompoundTooltip content="Help" schedule={scheduler.schedule}>
        <TooltipTrigger>
          <button data-trigger="" />
        </TooltipTrigger>
      </CompoundTooltip>,
    );
    await act(async () => {
      element("[data-trigger]").dispatchEvent(new FocusEvent("focus"));
    });
    await settle();
    expect(scheduler.pending()).toHaveLength(1);
    await elapse(scheduler.pending()[0] as { run: () => void });
    expect(element('[role="tooltip"]').hasAttribute("hidden")).toBe(false);
    view.unmount();
  });
});

describe("HoverCard", () => {
  it("renders a hidden dialog with its label and no content while closed", () => {
    const view = render(
      <HoverCard label="Ada Lovelace" children={[{ tag: "p", children: ["Mathematician"] }]} />,
    );
    const panel = element('[role="dialog"]');
    expect(panel.getAttribute("data-slot")).toBe("hover-card-content");
    expect(panel.getAttribute("aria-label")).toBe("Ada Lovelace");
    expect(panel.getAttribute("data-state")).toBe("closed");
    expect(panel.hasAttribute("hidden")).toBe(true);
    expect(panel.children).toHaveLength(0);
    expect(panel.hasAttribute("aria-modal")).toBe(false);
    view.unmount();
  });

  it("renders the content while open and drops it when closed", async () => {
    const anchor = anchorAt();
    const ref = createRef<HTMLElement>();
    const controller = createHoverCardController();
    const scheduler = manualScheduler();
    const view = render(
      <HoverCard
        ref={ref} controller={controller}
        label="Ada"
        anchor={() => anchor}
        schedule={scheduler.schedule}
        children={[{ tag: "strong", children: ["Mathematician"] }]}
      />,
    );
    act(() => controller.show());
    expect(scheduler.jobs[0]?.delay).toBe(300);
    await elapse(scheduler.jobs[0] as { run: () => void });
    const panel = element('[role="dialog"]');
    expect(panel.hasAttribute("hidden")).toBe(false);
    expect(panel.textContent).toBe("Mathematician");
    expect(panel.getAttribute("data-placement")).toBe("bottom");

    act(() => controller.close());
    await settleExit();
    expect(panel.hasAttribute("hidden")).toBe(true);
    expect(panel.children).toHaveLength(0);
    expect(panel.hasAttribute("data-placement")).toBe(false);
    view.unmount();
  });

  it("is controlled by its open prop and reports the gesture", async () => {
    const onOpenChange = vi.fn();
    const ref = createRef<HTMLElement>();
    const controller = createHoverCardController();
    const scheduler = manualScheduler();
    const view = render(
      <HoverCard
        ref={ref} controller={controller}
        open={false}
        label="Ada"
        schedule={scheduler.schedule}
        onOpenChange={onOpenChange}
      />,
    );
    act(() => controller.show());
    await elapse(scheduler.jobs[0] as { run: () => void });
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(element('[role="dialog"]').hasAttribute("hidden")).toBe(true);
    await view.rerender(
      <HoverCard
        ref={ref} controller={controller}
        open
        label="Ada"
        schedule={scheduler.schedule}
        onOpenChange={onOpenChange}
      />,
    );
    expect(element('[role="dialog"]').hasAttribute("hidden")).toBe(false);
    view.unmount();
  });

  it("closes on Escape and leaves an outside press to the page", async () => {
    const view = render(<HoverCard label="Ada" defaultOpen />);
    const press = new MouseEvent("pointerdown", {
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    await act(async () => {
      document.body.dispatchEvent(press);
    });
    await settle();
    expect(element('[role="dialog"]').getAttribute("data-state")).toBe("open");
    expect(press.defaultPrevented).toBe(false);

    const event = await escape();
    expect(event.defaultPrevented).toBe(true);
    await settleExit();
    expect(element('[role="dialog"]').hasAttribute("hidden")).toBe(true);
    view.unmount();
  });
});

describe("Loader", () => {
  it("mounts idle, forwards the host's channels and keeps the live region", () => {
    const view = render(<Loader className="host" data-testid="loader" />);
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
    view.unmount();
  });

  it("waits the delay, paints the spinner and label, and reports once", async () => {
    const scheduler = manualScheduler();
    const onVisibleChange = vi.fn();
    const view = render(
      <Loader
        loading
        label="Saving"
        delay={300}
        schedule={scheduler.schedule}
        onVisibleChange={onVisibleChange}
      />,
    );
    const root = element('[data-slot="loader"]');
    expect(root.getAttribute("data-state")).toBe("waiting");
    expect(scheduler.jobs[0]?.delay).toBe(300);
    expect(onVisibleChange).not.toHaveBeenCalled();

    await elapse(scheduler.jobs[0] as { run: () => void });
    expect(root.getAttribute("data-state")).toBe("shown");
    expect(root.hasAttribute("data-visible")).toBe(true);
    expect(element('[data-slot="spinner"]')).not.toBeNull();
    expect(element('[data-slot="loader-label"]').textContent).toBe("Saving");
    expect(onVisibleChange).toHaveBeenCalledTimes(1);
    expect(onVisibleChange).toHaveBeenLastCalledWith(true);
    view.unmount();
  });

  it("calls the wait off when the work finishes first", async () => {
    const scheduler = manualScheduler();
    const onVisibleChange = vi.fn();
    const view = render(
      <Loader loading schedule={scheduler.schedule} onVisibleChange={onVisibleChange} />,
    );
    expect(scheduler.pending()).toHaveLength(1);
    await view.rerender(
      <Loader loading={false} schedule={scheduler.schedule} onVisibleChange={onVisibleChange} />,
    );
    expect(scheduler.jobs[0]?.cancelled).toBe(true);
    expect(element('[data-slot="loader"]').getAttribute("data-state")).toBe("idle");
    expect(onVisibleChange).not.toHaveBeenCalled();
    view.unmount();
  });

  it("keeps the minimum visible time after it paints", async () => {
    let clock = 1_000;
    const scheduler = manualScheduler();
    const view = render(
      <Loader
        loading
        delay={0}
        minDuration={500}
        now={() => clock}
        schedule={scheduler.schedule}
      />,
    );
    expect(element('[data-slot="loader"]').getAttribute("data-state")).toBe("shown");

    clock += 100;
    await view.rerender(
      <Loader
        loading={false}
        delay={0}
        minDuration={500}
        now={() => clock}
        schedule={scheduler.schedule}
      />,
    );
    // 400ms of the minimum are left, so the spinner keeps painting.
    expect(element('[data-slot="loader"]').getAttribute("data-state")).toBe("shown");
    expect(scheduler.jobs[0]?.delay).toBe(400);
    await elapse(scheduler.jobs[0] as { run: () => void });
    expect(element('[data-slot="loader"]').getAttribute("data-state")).toBe("idle");
    view.unmount();
  });

  it("drops the label part when the host asks for no words", () => {
    const view = render(<Loader loading delay={0} label="" />);
    expect(element('[data-slot="loader"]').getAttribute("data-state")).toBe("shown");
    expect(document.querySelector('[data-slot="loader-label"]')).toBeNull();
    expect(element('[data-slot="spinner"]')).not.toBeNull();
    view.unmount();
  });
});
