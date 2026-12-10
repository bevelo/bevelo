// The compound overlays: the host's element is the trigger, the parts are read
// into the core component, and the one open boolean drives both the trigger's
// control attributes and the panel.
//
// These tests are about the seam, like compound-menu.test.tsx: what the parts
// contribute, what the root reads out of the tree, and that the value the host
// sets is the same value aria-expanded / aria-describedby and the panel show.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { PRESENCE_TIMEOUT } from "@bevelo/core";
import type { Schedule } from "@bevelo/core";
import * as barrel from "../src/index";
import { Button } from "../src/button";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "../src/alert-dialog";
import {
  Dialog,
  DialogActions,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "../src/dialog";
import { Popover, PopoverContent, PopoverTrigger, createPopoverController } from "../src/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "../src/tooltip";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

/**
 * Waits for a closing layer's deferred removal.
 *
 * A closing overlay stays in the document for the length of its exit so its
 * stylesheet can animate `[data-ending-style]`; jsdom has no `getAnimations`, so
 * the documented fallback is a timer and the closed representation arrives one
 * task after the close's flush. This is the timing-sensitive half of the
 * contract — the dismissal itself (focus, inertness, aria state) is immediate.
 */
async function settleExit(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, PRESENCE_TIMEOUT + 20));
  });
  await settle();
}

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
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
    },
  };
}

/** A click on a real DOM element, awaited until the kit has flushed. */
async function click(element: Element): Promise<void> {
  await act(async () => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
  await settle();
}

/** An outside press: the core's dismissal listens for pointerdown on the document. */
async function pressOutside(): Promise<void> {
  await act(async () => {
    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
  });
  await settle();
}

/** Escape on the document: the core's dismissal sees it wherever it happens. */
async function escape(): Promise<KeyboardEvent> {
  const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  await act(async () => {
    document.body.dispatchEvent(event);
  });
  await settle();
  return event;
}

/** The trigger the test wrote, not one the kit renders. */
function trigger(): HTMLElement {
  const element = container?.querySelector<HTMLElement>("[data-trigger]");
  if (!element) {
    throw new Error("no host trigger element rendered");
  }
  return element;
}

function dialogPanel(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[role="dialog"]');
  if (!element) {
    throw new Error("no dialog panel");
  }
  return element;
}

function tooltipBubble(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[role="tooltip"]');
  if (!element) {
    throw new Error("no tooltip bubble");
  }
  return element;
}

/** The popover's panel, found through the trigger's aria-controls (a closed
 * panel exposes no role, so the id is the only stable handle). */
function popoverPanel(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[data-slot="popover-content"]');
  if (!element) {
    throw new Error("no popover panel");
  }
  return element;
}

interface ManualScheduler {
  schedule: Schedule;
  jobs: { run: () => void; delay: number; cancelled: boolean }[];
  pending(): { run: () => void; delay: number; cancelled: boolean }[];
}

/** A clock the test owns, exactly like the core tooltip tests use. */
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

/** Runs one scheduled job inside act, as the elapsed delay would. */
/**
 * jsdom cannot answer a media query, and the kit's tooltip gates its affordance
 * on the platform foundation's input profile: `inputProfile(snapshot).hovers` is
 * false where the primary pointer is coarse and nothing can hover, so a pointer
 * that never arrives cannot open a bubble it could not close. Every test here
 * drives the trigger with a mouse (pointerenter, focus), so the environment
 * states one.
 */
function stubMousePointer(): void {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: query.includes("hover") || query.includes("pointer: fine"),
      media: query,
      onchange: null,
      addListener: () => { },
      removeListener: () => { },
      addEventListener: () => { },
      removeEventListener: () => { },
      dispatchEvent: () => false,
    }),
  });
}

async function elapse(job: { run: () => void }): Promise<void> {
  await act(async () => {
    job.run();
  });
  await settle();
}

beforeEach(() => {
  stubMousePointer();
});

afterEach(() => {
  // The kit's portal root outlives body.innerHTML: empty it so each test sees
  // only its own panel (and document.querySelector counts are meaningful).
  for (const root of document.querySelectorAll<HTMLElement>("[data-ui-layer-root]")) {
    root.replaceChildren();
    root.remove();
  }
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("dir");
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("barrel", () => {
  it("exposes the compound families", () => {
    expect(typeof barrel.Popover).toBe("function");
    expect(typeof barrel.PopoverTrigger).toBe("function");
    expect(typeof barrel.PopoverContent).toBe("function");
    expect(typeof barrel.Dialog).toBe("function");
    expect(typeof barrel.DialogClose).toBe("function");
    expect(typeof barrel.Tooltip).toBe("function");
    expect(typeof barrel.TooltipContent).toBe("function");
  });
});

describe("Popover", () => {
  function Sample(props: {
    open?: boolean;
    defaultOpen?: boolean;
    dismissible?: boolean | { escape?: boolean; outsidePress?: boolean };
    onDismissAttempt?: (details: { reason: string }) => void;
    onOpenChange?: (open: boolean, details: unknown) => void;
  }) {
    return (
      <Popover {...props}>
        <PopoverTrigger>
          <button data-trigger="" className="host">
            Details
          </button>
        </PopoverTrigger>
        <PopoverContent>
          <p>Panel body</p>
        </PopoverContent>
      </Popover>
    );
  }

  it("renders the host's element as the trigger, with no button of its own", async () => {
    const view = render(<Sample />);
    const button = trigger();
    expect(button.tagName).toBe("BUTTON");
    expect(button.className).toBe("host");
    expect(container?.querySelectorAll("button")).toHaveLength(1);
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    // The trigger points at its panel only while the panel is open.
    expect(button.hasAttribute("aria-controls")).toBe(false);
    await click(button);
    expect(document.getElementById(button.getAttribute("aria-controls") ?? "")).toBe(popoverPanel());
    view.unmount();
  });

  it("opens the panel on the trigger's click and renders the content", async () => {
    const view = render(<Sample />);
    await click(trigger());
    const panel = popoverPanel();
    expect(panel.hasAttribute("hidden")).toBe(false);
    expect(panel.textContent).toBe("Panel body");
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    view.unmount();
  });

  it("runs the host's onClick and still toggles", async () => {
    const onClick = vi.fn();
    const view = render(
      <Popover>
        <PopoverTrigger>
          <button data-trigger="" onClick={onClick}>
            Details
          </button>
        </PopoverTrigger>
        <PopoverContent>Body</PopoverContent>
      </Popover>,
    );
    await click(trigger());
    expect(onClick).toHaveBeenCalledTimes(1);
    // Chained, not replaced: the popover still opened.
    expect(popoverPanel().hasAttribute("hidden")).toBe(false);
    view.unmount();
  });

  it("renders an open panel without interaction when defaultOpen is set", async () => {
    const view = render(<Sample defaultOpen />);
    await settle();
    expect(popoverPanel().hasAttribute("hidden")).toBe(false);
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    view.unmount();
  });

  it("positions the panel against a virtual anchor rectangle", async () => {
    const virtualAnchor = {
      getBoundingClientRect: () => ({ x: 100, y: 100, width: 20, height: 10 }),
    };
    const view = render(
      <Popover defaultOpen>
        <PopoverTrigger>
          <button data-trigger="">Details</button>
        </PopoverTrigger>
        <PopoverContent anchor={virtualAnchor}>Body</PopoverContent>
      </Popover>,
    );
    await settle();
    expect(popoverPanel().style.marginLeft).toBe("110px");
    expect(popoverPanel().style.marginTop).toBe("118px");
    view.unmount();
  });

  it("positions an imperatively opened panel against a point anchor", async () => {
    const controller = createPopoverController();
    const view = render(
      <Popover controller={controller}>
        <PopoverContent>Body</PopoverContent>
      </Popover>,
    );
    await act(async () => {
      void controller.open({ anchor: { x: 150, y: 100 } });
    });
    await settle();
    expect(popoverPanel().style.marginLeft).toBe("150px");
    expect(popoverPanel().style.marginTop).toBe("108px");
    view.unmount();
  });

  it("reads a function anchor again when the panel repositions", async () => {
    let x = 100;
    const virtualAnchor = () => {
      const at = x;
      return {
        getBoundingClientRect: () => ({ x: at, y: 100, width: 20, height: 10 }),
      };
    };
    const view = render(
      <Popover defaultOpen>
        <PopoverTrigger>
          <button data-trigger="">Details</button>
        </PopoverTrigger>
        <PopoverContent anchor={virtualAnchor}>Body</PopoverContent>
      </Popover>,
    );
    await settle();
    expect(popoverPanel().style.marginLeft).toBe("110px");

    x = 180;
    await act(async () => {
      window.dispatchEvent(new Event("scroll"));
    });
    expect(popoverPanel().style.marginLeft).toBe("190px");
    view.unmount();
  });

  it("passes a logical inline side through to the panel", async () => {
    document.documentElement.setAttribute("dir", "rtl");
    const view = render(
      <Popover defaultOpen>
        <PopoverTrigger>
          <button data-trigger="">Details</button>
        </PopoverTrigger>
        <PopoverContent
          side="inline-end"
          anchor={{ getBoundingClientRect: () => ({ x: 100, y: 100, width: 20, height: 10 }) }}
        >
          Body
        </PopoverContent>
      </Popover>,
    );
    await settle();
    expect(popoverPanel().getAttribute("data-side")).toBe("inline-end");
    expect(popoverPanel().getAttribute("data-placement")).toBe("inline-end");
    view.unmount();
  });

  it("passes function-valued offsets through to positioning", async () => {
    const view = render(
      <Popover defaultOpen>
        <PopoverTrigger>
          <button data-trigger="">Details</button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          offset={({ anchor }) => anchor.width / 2 + 2}
          alignOffset={() => 5}
          anchor={{ getBoundingClientRect: () => ({ x: 100, y: 100, width: 20, height: 10 }) }}
        >
          Body
        </PopoverContent>
      </Popover>,
    );
    await settle();
    expect(popoverPanel().style.marginLeft).toBe("105px");
    expect(popoverPanel().style.marginTop).toBe("122px");
    view.unmount();
  });

  it("trap-focus traps Tab without making the page inert", async () => {
    const view = render(
      <Popover defaultOpen modal="trap-focus">
        <PopoverTrigger>
          <button data-trigger="">Details</button>
        </PopoverTrigger>
        <PopoverContent>
          <button data-first="">First</button>
          <button data-last="">Last</button>
        </PopoverContent>
      </Popover>,
    );
    await settle();
    expect(container?.hasAttribute("inert")).toBe(false);
    expect(popoverPanel().getAttribute("aria-modal")).toBe("true");
    const first = popoverPanel().querySelector<HTMLElement>("[data-first]")!;
    const last = popoverPanel().querySelector<HTMLElement>("[data-last]")!;
    last.focus();
    const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    last.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
    const outside = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
    await act(async () => {
      document.body.dispatchEvent(outside);
    });
    expect(outside.defaultPrevented).toBe(false);
    view.unmount();
  });

  it("modal true traps Tab and makes the page inert", async () => {
    const view = render(
      <Popover defaultOpen modal>
        <PopoverTrigger>
          <button data-trigger="">Details</button>
        </PopoverTrigger>
        <PopoverContent>
          <button data-first="">First</button>
          <button data-last="">Last</button>
        </PopoverContent>
      </Popover>,
    );
    await settle();
    expect(container?.hasAttribute("inert")).toBe(true);
    expect(popoverPanel().getAttribute("aria-modal")).toBe("true");
    const first = popoverPanel().querySelector<HTMLElement>("[data-first]")!;
    const last = popoverPanel().querySelector<HTMLElement>("[data-last]")!;
    last.focus();
    const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    last.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
    const outside = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
    await act(async () => {
      document.body.dispatchEvent(outside);
    });
    expect(outside.defaultPrevented).toBe(true);
    view.unmount();
  });

  it("can consume an outside press without isolating the page", async () => {
    const view = render(
      <Popover defaultOpen modal="trap-focus" consumeOutsidePress="all">
        <PopoverTrigger>
          <button data-trigger="">Details</button>
        </PopoverTrigger>
        <PopoverContent>Body</PopoverContent>
      </Popover>,
    );
    await settle();
    expect(container?.hasAttribute("inert")).toBe(false);
    const outside = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
    await act(async () => {
      document.body.dispatchEvent(outside);
    });
    expect(outside.defaultPrevented).toBe(true);
    await settleExit();
    expect(popoverPanel().hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("unmounts a closed panel when keepMounted is false", async () => {
    const view = render(
      <Popover>
        <PopoverTrigger>
          <button data-trigger="">Details</button>
        </PopoverTrigger>
        <PopoverContent keepMounted={false}>Body</PopoverContent>
      </Popover>,
    );
    expect(document.querySelector('[data-slot="popover-content"]')).toBeNull();

    await click(trigger());
    expect(popoverPanel().textContent).toContain("Body");
    await escape();
    await settleExit();
    expect(document.querySelector('[data-slot="popover-content"]')).toBeNull();
    view.unmount();
  });

  it("positions against a reference cell anchor", async () => {
    const anchorElement = document.createElement("button");
    document.body.append(anchorElement);
    anchorElement.getBoundingClientRect = () => ({
      x: 100,
      y: 100,
      width: 20,
      height: 10,
      top: 100,
      right: 120,
      bottom: 110,
      left: 100,
      toJSON: () => ({}),
    });
    const reference = { current: anchorElement };
    const view = render(
      <Popover defaultOpen>
        <PopoverTrigger>
          <button data-trigger="">Details</button>
        </PopoverTrigger>
        <PopoverContent anchor={reference}>Body</PopoverContent>
      </Popover>,
    );
    await settle();
    expect(popoverPanel().style.marginLeft).toBe("110px");
    view.unmount();
    anchorElement.remove();
  });

  it("closes on Escape and reports it", async () => {
    const onOpenChange = vi.fn();
    const view = render(<Sample defaultOpen onOpenChange={onOpenChange} />);
    await settle();
    await escape();
    await settleExit();
    expect(popoverPanel().hasAttribute("hidden")).toBe(true);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "dismiss" }));
    view.unmount();
  });

  it("closes on a press outside the panel", async () => {
    const view = render(<Sample defaultOpen />);
    await settle();
    await pressOutside();
    await settleExit();
    expect(popoverPanel().hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("can refuse outside presses while Escape still closes", async () => {
    const onDismissAttempt = vi.fn();
    const view = render(
      <Sample defaultOpen dismissible={{ outsidePress: false }} onDismissAttempt={onDismissAttempt} />,
    );
    await settle();
    await pressOutside();
    await settleExit();
    expect(popoverPanel().hasAttribute("hidden")).toBe(false);
    expect(onDismissAttempt).toHaveBeenCalledWith(expect.objectContaining({ reason: "outside-press" }));
    await escape();
    await settleExit();
    expect(popoverPanel().hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("can refuse Escape while an outside press still closes", async () => {
    const onDismissAttempt = vi.fn();
    const view = render(
      <Sample defaultOpen dismissible={{ escape: false }} onDismissAttempt={onDismissAttempt} />,
    );
    await settle();
    await escape();
    await settleExit();
    expect(popoverPanel().hasAttribute("hidden")).toBe(false);
    expect(onDismissAttempt).toHaveBeenCalledWith(expect.objectContaining({ reason: "escape-key" }));
    await pressOutside();
    await settleExit();
    expect(popoverPanel().hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("accepts a kit component as the trigger, writing the state onto its element", async () => {
    const view = render(
      <Popover>
        <PopoverTrigger>
          <Button>Details</Button>
        </PopoverTrigger>
        <PopoverContent>Body</PopoverContent>
      </Popover>,
    );
    const button = container?.querySelector<HTMLElement>("button");
    if (!button) {
      throw new Error("no kit button rendered");
    }
    // The wrapper consumes props, so the state has to reach the element the
    // component rendered, not the component's props.
    expect(button.getAttribute("aria-expanded")).toBe("false");
    await click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(button.getAttribute("aria-controls") ?? "")?.hasAttribute("hidden")).toBe(false);
    view.unmount();
  });

  it("shows the panel the host asked for and ignores its own request when controlled", async () => {
    const onOpenChange = vi.fn();
    const view = render(<Sample open={false} onOpenChange={onOpenChange} />);
    await click(trigger());
    expect(onOpenChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: "trigger-press" }));
    // Controlled: the request alone must not change what is on screen.
    expect(popoverPanel().hasAttribute("hidden")).toBe(true);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");

    await view.rerender(<Sample open onOpenChange={onOpenChange} />);
    expect(popoverPanel().hasAttribute("hidden")).toBe(false);
    expect(trigger().getAttribute("aria-expanded")).toBe("true");

    await view.rerender(<Sample open={false} onOpenChange={onOpenChange} />);
    await settleExit();
    expect(popoverPanel().hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("reports when opening and closing have completed", async () => {
    const onOpenChangeComplete = vi.fn();
    const view = render(
      <Popover defaultOpen>
        <PopoverTrigger>
          <button data-trigger="">Details</button>
        </PopoverTrigger>
        <PopoverContent onOpenChangeComplete={onOpenChangeComplete}>Body</PopoverContent>
      </Popover>,
    );
    await settle();
    expect(onOpenChangeComplete).not.toHaveBeenCalled();

    await escape();
    await settleExit();
    expect(onOpenChangeComplete).toHaveBeenLastCalledWith(false);

    await click(trigger());
    await settleExit();
    expect(onOpenChangeComplete).toHaveBeenLastCalledWith(true);
    expect(onOpenChangeComplete).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it("lets an explicit aria-labelledby win over the panel's generated labelling", async () => {
    const view = render(
      <Popover defaultOpen>
        <PopoverTrigger>
          <button data-trigger="" id="details-trigger">
            Details
          </button>
        </PopoverTrigger>
        <PopoverContent aria-labelledby="external-label">Body</PopoverContent>
      </Popover>,
    );
    await settle();
    expect(popoverPanel().getAttribute("aria-labelledby")).toBe("external-label");
    view.unmount();
  });

  it("renders a kit component inside the panel", async () => {
    const onPress = vi.fn();
    const view = render(
      <Popover>
        <PopoverTrigger>
          <button data-trigger="">Details</button>
        </PopoverTrigger>
        <PopoverContent label="Delivery details">
          <p>Dispatched on Tuesday.</p>
          <Button onClick={onPress}>Track it</Button>
        </PopoverContent>
      </Popover>,
    );
    await click(trigger());
    const panel = popoverPanel();
    // The panel's content is the host's JSX, portalled into the content slot.
    expect(panel.querySelector('[data-slot="content"] p')?.textContent).toBe(
      "Dispatched on Tuesday.",
    );
    const button = panel.querySelector<HTMLElement>("button");
    expect(button?.textContent).toBe("Track it");
    await click(button as HTMLElement);
    expect(onPress).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});

describe("Dialog", () => {
  function Sample(props: {
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
  }) {
    return (
      <Dialog {...props}>
        <DialogTrigger>
          <button data-trigger="" className="host">
            Delete…
          </button>
        </DialogTrigger>
        <DialogContent label="Delete project">
          <DialogTitle>Delete project</DialogTitle>
          <DialogDescription>This cannot be undone.</DialogDescription>
          <p>Body copy</p>
          <DialogActions>
            <button data-cancel="">Cancel</button>
            <DialogClose>Delete</DialogClose>
          </DialogActions>
        </DialogContent>
      </Dialog>
    );
  }

  it("renders the host's element as the trigger and opens the panel on click", async () => {
    const view = render(<Sample />);
    const button = trigger();
    expect(button.tagName).toBe("BUTTON");
    expect(button.className).toBe("host");
    expect(container?.querySelectorAll("button")).toHaveLength(1);
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.hasAttribute("aria-expanded")).toBe(false);

    await click(button);
    const panel = dialogPanel();
    expect(panel.hasAttribute("hidden")).toBe(false);
    expect(button.hasAttribute("aria-expanded")).toBe(false);
    view.unmount();
  });

  it("renders the title, the description and the action row into the panel", async () => {
    const view = render(<Sample defaultOpen />);
    await settle();
    const panel = dialogPanel();
    expect(panel.querySelector('[data-part="title"]')?.textContent).toBe("Delete project");
    expect(panel.querySelector('[data-part="description"]')?.textContent).toBe(
      "This cannot be undone.",
    );
    expect(panel.querySelector('[data-part="actions"]')).not.toBeNull();
    expect(panel.querySelector('[data-cancel]')?.textContent).toBe("Cancel");
    expect(panel.querySelector('[data-part="actions"] [data-part="close"]')?.textContent).toBe(
      "Delete",
    );
    view.unmount();
  });

  it("points the panel's aria-labelledby and aria-describedby at the parts", async () => {
    const view = render(<Sample defaultOpen />);
    await settle();
    const panel = dialogPanel();
    // DialogContent's label is still the declared name...
    expect(panel.getAttribute("aria-label")).toBe("Delete project");
    // ...and the title/description are reachable by id.
    const titleId = panel.getAttribute("aria-labelledby");
    const descriptionId = panel.getAttribute("aria-describedby");
    expect(titleId).toBeTruthy();
    expect(descriptionId).toBeTruthy();
    expect(document.getElementById(titleId ?? "")?.textContent).toBe("Delete project");
    expect(document.getElementById(descriptionId ?? "")?.textContent).toBe(
      "This cannot be undone.",
    );
    view.unmount();
  });

  it("closes from DialogClose inside the action row", async () => {
    const onOpenChange = vi.fn();
    const view = render(<Sample defaultOpen onOpenChange={onOpenChange} />);
    await settle();
    const close = dialogPanel().querySelector('[data-part="actions"] [data-part="close"]');
    if (!close) {
      throw new Error("no close button in the panel");
    }
    await click(close);
    await settleExit();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "close-press" }));
    view.unmount();
  });

  it("renders a mounted DialogClose as a real button outside the panel", async () => {
    const view = render(
      <Dialog defaultOpen>
        <DialogTrigger>
          <button data-trigger="">Open</button>
        </DialogTrigger>
        <DialogContent label="Settings">
          <p>Body</p>
        </DialogContent>
        <DialogClose>Dismiss</DialogClose>
      </Dialog>,
    );
    await settle();
    const hostClose = container?.querySelector<HTMLElement>('button[data-part="close"]');
    expect(hostClose?.textContent).toBe("Dismiss");
    await click(hostClose as HTMLElement);
    await settleExit();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    view.unmount();
  });

  it("closes on Escape with the core's reason", async () => {
    const onOpenChange = vi.fn();
    const view = render(<Sample defaultOpen onOpenChange={onOpenChange} />);
    await settle();
    await escape();
    await settleExit();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "escape-key" }));
    view.unmount();
  });

  it("shows the panel the host asked for and ignores its own request when controlled", async () => {
    const onOpenChange = vi.fn();
    const view = render(<Sample open={false} onOpenChange={onOpenChange} />);
    await click(trigger());
    expect(onOpenChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: "trigger-press" }));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(trigger().hasAttribute("aria-expanded")).toBe(false);

    await view.rerender(<Sample open onOpenChange={onOpenChange} />);
    expect(dialogPanel().hasAttribute("hidden")).toBe(false);
    expect(trigger().hasAttribute("aria-expanded")).toBe(false);
    view.unmount();
  });

  it("renders an open panel without interaction when defaultOpen is set", async () => {
    const view = render(<Sample defaultOpen />);
    await settle();
    expect(dialogPanel().hasAttribute("hidden")).toBe(false);
    expect(trigger().hasAttribute("aria-expanded")).toBe(false);
    view.unmount();
  });

  it("renders React content in the panel, including a kit component", async () => {
    const onPress = vi.fn();
    const view = render(
      <Dialog defaultOpen>
        <DialogTrigger>
          <button data-trigger="">Open</button>
        </DialogTrigger>
        <DialogContent label="Announcement">
          <p>Releases ship on Fridays.</p>
          <Button onClick={onPress}>Refresh</Button>
        </DialogContent>
      </Dialog>,
    );
    await settle();
    const slot = dialogPanel().querySelector('[data-slot="content"]');
    expect(slot?.querySelector("p")?.textContent).toBe("Releases ship on Fridays.");
    const button = slot?.querySelector<HTMLElement>("button");
    expect(button?.textContent).toBe("Refresh");
    await click(button as HTMLElement);
    expect(onPress).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("renders text, expressions and markup in the panel in order", async () => {
    const view = render(
      <Dialog defaultOpen>
        <DialogTrigger>
          <button data-trigger="">Open</button>
        </DialogTrigger>
        <DialogContent label="Count">
          Three items: {3}
          <span data-mark="">!</span>
        </DialogContent>
      </Dialog>,
    );
    await settle();
    const panel = dialogPanel();
    expect(panel.querySelector('[data-slot="content"]')?.textContent).toBe("Three items: 3!");
    expect(panel.querySelector("[data-mark]")?.textContent).toBe("!");
    view.unmount();
  });

  it("renders DialogActions as a real row container holding kit components", async () => {
    const onPress = vi.fn();
    const view = render(
      <Dialog defaultOpen>
        <DialogTrigger>
          <button data-trigger="">Open</button>
        </DialogTrigger>
        <DialogContent label="Row">
          <p>Body</p>
          <DialogActions>
            <Button onClick={onPress}>Save</Button>
          </DialogActions>
        </DialogContent>
      </Dialog>,
    );
    await settle();
    const row = dialogPanel().querySelector<HTMLElement>('[data-part="actions"]');
    expect(row?.tagName).toBe("DIV");
    const button = row?.querySelector<HTMLElement>("button");
    expect(button?.textContent).toBe("Save");
    await click(button as HTMLElement);
    expect(onPress).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("keeps aria-labelledby resolving to a title rendered in the panel's slot", async () => {
    const view = render(
      <Dialog defaultOpen>
        <DialogTrigger>
          <button data-trigger="">Open</button>
        </DialogTrigger>
        <DialogContent label="Settings">
          <DialogTitle>Settings</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    await settle();
    const panel = dialogPanel();
    const titleId = panel.getAttribute("aria-labelledby") ?? "";
    expect(titleId).toBeTruthy();
    const title = document.getElementById(titleId);
    expect(title?.tagName).toBe("H2");
    expect(title?.getAttribute("data-part")).toBe("title");
    // The title is part of the portalled React tree, inside the content slot.
    expect(title?.closest('[data-slot="content"]')).toBe(
      panel.querySelector('[data-slot="content"]'),
    );
    view.unmount();
  });

  it("closes from a DialogClose rendered as a real button inside the panel", async () => {
    const onOpenChange = vi.fn();
    const view = render(
      <Dialog defaultOpen onOpenChange={onOpenChange}>
        <DialogTrigger>
          <button data-trigger="">Open</button>
        </DialogTrigger>
        <DialogContent label="Close inside">
          <p>Body</p>
          <DialogClose>Dismiss</DialogClose>
        </DialogContent>
      </Dialog>,
    );
    await settle();
    const close = dialogPanel().querySelector<HTMLElement>('button[data-part="close"]');
    expect(close?.textContent).toBe("Dismiss");
    await click(close as HTMLElement);
    await settleExit();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "close-press" }));
    view.unmount();
  });

  it("still renders a Child[] description tree passed to DialogContent", async () => {
    const view = render(
      <Dialog defaultOpen>
        <DialogTrigger>
          <button data-trigger="">Open</button>
        </DialogTrigger>
        <DialogContent
          label="Description children"
          children={[{ tag: "p", children: ["From a Child[] tree"] }] as unknown as ReactNode}
        />
      </Dialog>,
    );
    await settle();
    // No marker in the content: the body is description-shaped, so it takes the
    // description channel exactly as it did before slots existed.
    expect(dialogPanel().textContent).toContain("From a Child[] tree");
    view.unmount();
  });

  it("keeps the host's trigger mounted and identity-stable across open and close", async () => {
    const view = render(<Sample />);
    // The element a host holds on to.
    const hostTrigger = trigger();
    expect(document.contains(hostTrigger)).toBe(true);
    expect(hostTrigger.isConnected).toBe(true);

    // Cycle one, all mouse: open on the trigger, close on the trigger again.
    await click(hostTrigger);
    expect(dialogPanel().hasAttribute("hidden")).toBe(false);
    expect(document.contains(hostTrigger)).toBe(true);
    expect(hostTrigger.isConnected).toBe(true);
    expect(trigger()).toBe(hostTrigger);
    expect(hostTrigger.hasAttribute("aria-expanded")).toBe(false);

    await click(hostTrigger);
    await settleExit();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.contains(hostTrigger)).toBe(true);
    expect(hostTrigger.isConnected).toBe(true);
    expect(trigger()).toBe(hostTrigger);
    expect(hostTrigger.hasAttribute("aria-expanded")).toBe(false);

    // Cycle two: open on the trigger, close with Escape, and focus comes home
    // to the same element it left from.
    hostTrigger.focus();
    await click(hostTrigger);
    expect(dialogPanel().hasAttribute("hidden")).toBe(false);
    expect(document.contains(hostTrigger)).toBe(true);
    expect(hostTrigger.isConnected).toBe(true);
    expect(trigger()).toBe(hostTrigger);

    await escape();
    await settleExit();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.contains(hostTrigger)).toBe(true);
    expect(hostTrigger.isConnected).toBe(true);
    expect(trigger()).toBe(hostTrigger);
    expect(hostTrigger.hasAttribute("aria-expanded")).toBe(false);
    // The control attributes belong to the trigger for as long as it exists.
    expect(hostTrigger.getAttribute("aria-haspopup")).toBe("dialog");
    expect(document.activeElement).toBe(hostTrigger);
    view.unmount();
  });

  it("keeps the trigger node when a controlled open value changes", async () => {
    const onOpenChange = vi.fn();
    const view = render(<Sample open={false} onOpenChange={onOpenChange} />);
    const hostTrigger = trigger();
    expect(hostTrigger.isConnected).toBe(true);

    // The host answers the request: no click, just a new value and a re-render.
    await view.rerender(<Sample open onOpenChange={onOpenChange} />);
    expect(dialogPanel().hasAttribute("hidden")).toBe(false);
    expect(document.contains(hostTrigger)).toBe(true);
    expect(hostTrigger.isConnected).toBe(true);
    expect(trigger()).toBe(hostTrigger);
    expect(hostTrigger.hasAttribute("aria-expanded")).toBe(false);

    await view.rerender(<Sample open={false} onOpenChange={onOpenChange} />);
    await settleExit();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.contains(hostTrigger)).toBe(true);
    expect(hostTrigger.isConnected).toBe(true);
    expect(trigger()).toBe(hostTrigger);
    expect(hostTrigger.hasAttribute("aria-expanded")).toBe(false);
    view.unmount();
  });

  it("still throws when a part is used outside its family", () => {
    expect(() => render(<DialogClose>Close</DialogClose>)).toThrow(
      "<DialogClose> must be rendered inside <Dialog>.",
    );
  });
});

describe("Tooltip", () => {
  it("renders the host's element as the trigger and the content as the bubble text", async () => {
    const view = render(
      <Tooltip>
        <TooltipTrigger>
          <button data-trigger="" className="host">
            Copy
          </button>
        </TooltipTrigger>
        <TooltipContent>Copy to clipboard</TooltipContent>
      </Tooltip>,
    );
    const button = trigger();
    expect(button.tagName).toBe("BUTTON");
    expect(button.className).toBe("host");
    expect(button.getAttribute("aria-describedby")).toBeNull();
    expect(tooltipBubble().textContent).toBe("Copy to clipboard");
    expect(tooltipBubble().hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("opens after delayDuration on pointerenter and describes the trigger while open", async () => {
    const scheduler = manualScheduler();
    const view = render(
      <Tooltip content="Copy to clipboard" delayDuration={250} schedule={scheduler.schedule}>
        <TooltipTrigger>
          <button data-trigger="">Copy</button>
        </TooltipTrigger>
      </Tooltip>,
    );
    await act(async () => {
      trigger().dispatchEvent(new Event("pointerenter"));
    });
    await settle();
    expect(scheduler.jobs).toHaveLength(1);
    expect(scheduler.jobs[0]?.delay).toBe(250);
    expect(tooltipBubble().hasAttribute("hidden")).toBe(true);

    await elapse(scheduler.jobs[0] as { run: () => void });
    expect(tooltipBubble().hasAttribute("hidden")).toBe(false);
    expect(trigger().getAttribute("aria-describedby")).toBe(tooltipBubble().id);
    view.unmount();
  });

  it("closes after closeDelay on pointerleave", async () => {
    const scheduler = manualScheduler();
    const view = render(
      <Tooltip content="Help" schedule={scheduler.schedule}>
        <TooltipTrigger>
          <button data-trigger="">Open</button>
        </TooltipTrigger>
      </Tooltip>,
    );
    await act(async () => {
      trigger().dispatchEvent(new Event("pointerenter"));
    });
    await settle();
    await elapse(scheduler.jobs[0] as { run: () => void });
    expect(tooltipBubble().hasAttribute("hidden")).toBe(false);
    await act(async () => {
      trigger().dispatchEvent(new Event("pointerleave"));
    });
    await settle();
    expect(scheduler.jobs[1]?.delay).toBe(100);
    await elapse(scheduler.jobs[1] as { run: () => void });
    await settleExit();
    expect(tooltipBubble().hasAttribute("hidden")).toBe(true);
    expect(trigger().getAttribute("aria-describedby")).toBeNull();
    view.unmount();
  });

  it("hides on Escape", async () => {
    const view = render(
      <Tooltip content="Help" defaultOpen>
        <TooltipTrigger>
          <button data-trigger="" />
        </TooltipTrigger>
      </Tooltip>,
    );
    await settle();
    expect(tooltipBubble().hasAttribute("hidden")).toBe(false);
    const event = await escape();
    expect(event.defaultPrevented).toBe(true);
    await settleExit();
    expect(tooltipBubble().hasAttribute("hidden")).toBe(true);
    expect(trigger().getAttribute("aria-describedby")).toBeNull();
    view.unmount();
  });

  it("cancels a pending show when Escape arrives before the delay elapses", async () => {
    const scheduler = manualScheduler();
    const view = render(
      <Tooltip content="Help" schedule={scheduler.schedule}>
        <TooltipTrigger>
          <button data-trigger="" />
        </TooltipTrigger>
      </Tooltip>,
    );
    await act(async () => {
      trigger().dispatchEvent(new Event("pointerenter"));
    });
    await settle();
    await act(async () => {
      trigger().dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    });
    await settle();
    expect(scheduler.pending()).toHaveLength(0);
    expect(tooltipBubble().hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("accepts a kit component as the trigger, wiring hover onto its element", async () => {
    const scheduler = manualScheduler();
    const view = render(
      <Tooltip content="Copy to clipboard" schedule={scheduler.schedule}>
        <TooltipTrigger>
          <Button>Copy</Button>
        </TooltipTrigger>
      </Tooltip>,
    );
    const button = container?.querySelector<HTMLElement>("button");
    if (!button) {
      throw new Error("no kit button rendered");
    }
    await act(async () => {
      button.dispatchEvent(new Event("pointerenter"));
    });
    await settle();
    expect(scheduler.pending()).toHaveLength(1);
    await elapse(scheduler.pending()[0] as { run: () => void });
    expect(tooltipBubble().hasAttribute("hidden")).toBe(false);
    expect(button.getAttribute("aria-describedby")).toBe(tooltipBubble().id);
    view.unmount();
  });

  it("shows the window the host asked for and ignores its own request when controlled", async () => {
    const onOpenChange = vi.fn();
    const scheduler = manualScheduler();
    const sample = (open: boolean) => (
      <Tooltip content="Help" open={open} schedule={scheduler.schedule} onOpenChange={onOpenChange}>
        <TooltipTrigger>
          <button data-trigger="" />
        </TooltipTrigger>
      </Tooltip>
    );
    const view = render(sample(false));
    await act(async () => {
      trigger().dispatchEvent(new Event("pointerenter"));
    });
    await settle();
    await elapse(scheduler.jobs[0] as { run: () => void });
    expect(onOpenChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: "trigger-hover" }));
    expect(tooltipBubble().hasAttribute("hidden")).toBe(true);

    await view.rerender(sample(true));
    expect(tooltipBubble().hasAttribute("hidden")).toBe(false);
    // The trigger has no name of its own, so the bubble names it.
    expect(trigger().getAttribute("aria-labelledby")).toBe(tooltipBubble().id);
    view.unmount();
  });

  it("renders JSX content in the bubble", async () => {
    const view = render(
      <Tooltip defaultOpen>
        <TooltipTrigger>
          <button data-trigger="" />
        </TooltipTrigger>
        <TooltipContent>
          <strong>Copy</strong> to clipboard
        </TooltipContent>
      </Tooltip>,
    );
    await settle();
    const bubble = tooltipBubble();
    expect(bubble.querySelector("strong")?.textContent).toBe("Copy");
    expect(bubble.textContent).toBe("Copy to clipboard");
    view.unmount();
  });
});


describe("AlertDialog compound agent confirmation", () => {
  it("marks value=confirm as the answer an agent cannot self-approve", async () => {
    const view = render(
      <AlertDialog defaultOpen>
        <AlertDialogTrigger>Delete project</AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogTitle>Delete project</AlertDialogTitle>
          <AlertDialogClose>Keep</AlertDialogClose>
          <AlertDialogClose value="confirm">Delete</AlertDialogClose>
        </AlertDialogContent>
      </AlertDialog>,
    );
    await settle();
    const panel = document.querySelector('[role="alertdialog"]');
    expect(panel).not.toBeNull();
    const keep = Array.from(panel?.querySelectorAll("button") ?? []).find((button) => button.textContent === "Keep");
    const del = Array.from(panel?.querySelectorAll("button") ?? []).find((button) => button.textContent === "Delete");
    expect(keep?.hasAttribute("data-agent-confirm")).toBe(false);
    expect(del?.getAttribute("data-agent-confirm")).toBe("");
    view.unmount();
  });
});
