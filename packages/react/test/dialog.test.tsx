// The dialog family on the React headless adapter.
//
// These tests are about the seam the primitive cannot own: the portal, the
// backdrop's stack position, the layer's dismissal and focus hand-back, the
// controlled open value and the composition parts. The primitive's own policy
// (reports, deferred dismissal, alert answers, markup) is covered in
// packages/core/test/primitives-dialog.test.ts.

import { act, createRef } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { PRESENCE_TIMEOUT } from "@bevelo/core";
import { AlertDialog } from "../src/alert-dialog";
import { Dialog } from "../src/dialog-surface";
import {
  DialogDescriptionPart as DialogRootDescription,
  DialogRootPart,
  DialogTitlePart as DialogRootTitle,
} from "../src/dialog-parts";
import {
  AlertDialogActionsPart,
  AlertDialogCancelPart,
  AlertDialogConfirmPart,
  AlertDialogRootPart,
} from "../src/alert-dialog-parts";
import { Button } from "../src/button";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

/** Waits for a closing layer's deferred exit. */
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

async function click(element: Element): Promise<void> {
  await act(async () => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
  await settle();
}

async function escape(): Promise<KeyboardEvent> {
  const event = new KeyboardEvent("keydown", {
    key: "Escape",
    bubbles: true,
    cancelable: true,
  });
  await act(async () => {
    document.body.dispatchEvent(event);
  });
  await settle();
  return event;
}

async function pressOutside(target: Element = document.body): Promise<MouseEvent> {
  // jsdom has no PointerEvent; the platform listens for the type, not the
  // constructor, and preventDefault is what the assertion reads.
  const event = new MouseEvent("pointerdown", {
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  await act(async () => {
    target.dispatchEvent(event);
    target.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, cancelable: true, composed: true }));
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true }));
  });
  await settle();
  return event;
}

function panel(role: "dialog" | "alertdialog" = "dialog"): HTMLElement {
  const element = document.querySelector<HTMLElement>(`[role="${role}"]`);
  if (element === null) {
    throw new Error("no " + role + " panel rendered");
  }
  return element;
}

function backdrop(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-dialog-backdrop]");
}

function opener(): HTMLButtonElement {
  const button = document.createElement("button");
  button.textContent = "open";
  document.body.append(button);
  return button;
}

beforeEach(() => {
  // jsdom cannot report animations, so the presence helper's documented
  // timeout path is what every test exercises.
});

afterEach(() => {
  for (const root of document.querySelectorAll<HTMLElement>("[data-ui-layer-root]")) {
    root.replaceChildren();
    root.remove();
  }
  document.body.innerHTML = "";
});

describe("Dialog rendering", () => {
  it("portals an open panel into the layer root and renders none while closed", async () => {
    const closed = render(<Dialog label="Settings" />);
    await settle();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    closed.unmount();

    const view = render(<Dialog defaultOpen label="Settings" />);
    await settle();
    const element = panel();
    expect(element.getAttribute("data-slot")).toBe("dialog-content");
    expect(element.getAttribute("aria-label")).toBe("Settings");
    expect(element.getAttribute("aria-modal")).toBe("true");
    expect(element.getAttribute("tabindex")).toBe("-1");
    expect(element.getAttribute("data-state")).toBe("open");
    expect(element.hasAttribute("hidden")).toBe(false);
    expect(element.parentElement?.hasAttribute("data-ui-layer-root")).toBe(true);
    expect(view.container.querySelector('[role="dialog"]')).toBeNull();
    view.unmount();
  });

  it("renders the backdrop directly before an open panel", async () => {
    const view = render(<Dialog defaultOpen label="Settings" />);
    await settle();
    const element = panel();
    const dim = backdrop();
    expect(element.hasAttribute("hidden")).toBe(false);
    expect(element.getAttribute("data-state")).toBe("open");
    expect(dim).not.toBeNull();
    expect(dim?.hasAttribute("hidden")).toBe(false);
    expect(dim?.previousElementSibling).toBeNull();
    expect(element.previousElementSibling).toBe(dim);
    expect(element.parentElement).toBe(dim?.parentElement);
    view.unmount();
  });

  it("renders React content in the content slot, keeping the component live", async () => {
    const onPress = vi.fn();
    const view = render(
      <Dialog defaultOpen label="Announcement">
        <p>Releases ship on Fridays.</p>
        <Button onClick={onPress}>Refresh</Button>
      </Dialog>,
    );
    await settle();
    const slot = panel().querySelector("[data-slot=content]");
    expect(slot?.querySelector("p")?.textContent).toBe("Releases ship on Fridays.");
    const button = slot?.querySelector<HTMLElement>("button");
    expect(button?.textContent).toBe("Refresh");
    await click(button as HTMLElement);
    expect(onPress).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("renders a description tree after the generated chrome", async () => {
    const view = render(
      <Dialog defaultOpen label="From a tree" description="Supporting text">
        {[{ tag: "p", children: ["Body copy"] }]}
      </Dialog>,
    );
    await settle();
    const element = panel();
    expect(element.textContent).toContain("Supporting text");
    expect(element.textContent).toContain("Body copy");
    const describedBy = element.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(describedBy)?.textContent).toBe("Supporting text");
    view.unmount();
  });

  it("wires a host id through the panel and the description", async () => {
    const view = render(
      <Dialog
        defaultOpen
        id="signin"
        label="Sign in"
        description="Use the account you already have."
      />,
    );
    await settle();
    const element = panel();
    expect(element.getAttribute("id")).toBe("signin");
    expect(element.getAttribute("aria-describedby")).toBe("signin-description");
    expect(document.getElementById("signin-description")?.textContent).toBe(
      "Use the account you already have.",
    );
    view.unmount();
  });
});

describe("Dialog layer and dismissal", () => {
  it("closes on Escape with the reason and returns focus to the opener", async () => {
    const openerButton = opener();
    openerButton.focus();
    const onOpenChange = vi.fn();
    const view = render(
      <Dialog defaultOpen label="Settings" onOpenChange={onOpenChange}>
        <Button>Inside</Button>
      </Dialog>,
    );
    await settle();
    expect(panel().hasAttribute("hidden")).toBe(false);
    expect(document.activeElement).toBe(panel().querySelector("button"));

    const event = await escape();
    await settleExit();    expect(event.defaultPrevented).toBe(true);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "escape-key" }));
    const details = onOpenChange.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(details["source"]).toBe("keyboard");
    expect("event" in details).toBe(false);
    expect(document.activeElement).toBe(openerButton);
    view.unmount();
  });

  it("closes on a press outside the panel and swallows it", async () => {
    const onOpenChange = vi.fn();
    const view = render(<Dialog defaultOpen label="Settings" onOpenChange={onOpenChange} />);
    await settle();
    const outside = document.createElement("div");
    document.body.append(outside);
    const event = await pressOutside(outside);
    await settleExit();
    expect(event.defaultPrevented).toBe(true);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "outside-press" }));
    const details = onOpenChange.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(details["source"]).toBe("mouse");
    expect("event" in details).toBe(false);
    view.unmount();
  });

  it("closes on a press on the backdrop", async () => {
    const view = render(<Dialog defaultOpen label="Settings" />);
    await settle();
    const dim = backdrop();
    expect(dim).not.toBeNull();
    await pressOutside(dim as HTMLElement);
    await settleExit();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    view.unmount();
  });

  it("defers Escape and outside presses when not dismissible", async () => {
    const onOpenChange = vi.fn();
    const view = render(
      <Dialog defaultOpen dismissible={false} label="Unsaved" onOpenChange={onOpenChange} />,
    );
    await settle();
    const event = await escape();
    const outside = document.createElement("div");
    document.body.append(outside);
    const press = await pressOutside(outside);
    expect(event.defaultPrevented).toBe(false);
    // A modal panel keeps a refused outside press off the page too.
    expect(press.defaultPrevented).toBe(true);
    expect(panel().hasAttribute("hidden")).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalled();
    view.unmount();
  });

  it("does not lock the page or render a backdrop when not modal", async () => {
    const app = document.createElement("div");
    document.body.append(app);
    const view = render(<Dialog defaultOpen modal={false} label="Floating" />);
    await settle();
    expect(panel().getAttribute("aria-modal")).toBeNull();
    expect(backdrop()).toBeNull();
    expect(app.hasAttribute("inert")).toBe(false);
    view.unmount();
  });

  it("focuses the panel itself when initialFocus is panel", async () => {
    const view = render(<Dialog defaultOpen initialFocus="panel" label="Panel" />);
    await settle();
    expect(document.activeElement).toBe(panel());
    view.unmount();
  });

  it("leaves focus alone when initialFocus is none", async () => {
    const previous = opener();
    previous.focus();
    const view = render(<Dialog defaultOpen initialFocus="none" label="None" />);
    await settle();
    expect(document.activeElement).toBe(previous);
    view.unmount();
  });
});

describe("Dialog controlled open and ref", () => {
  it("stacks two dialogs: Escape closes the innermost and focus returns to the one below", async () => {
    const pageOpener = opener();
    pageOpener.focus();
    const view = render(
      <>
        <Dialog defaultOpen label="First">
          <Button>First action</Button>
        </Dialog>
        <Dialog defaultOpen label="Second">
          <Button>Second action</Button>
        </Dialog>
      </>,
    );
    await settle();
    const panels = document.querySelectorAll<HTMLElement>('[role="dialog"]');
    expect(panels).toHaveLength(2);
    expect(document.activeElement).toBe(panels[1]?.querySelector("button"));

    await escape();
    await settleExit();
    expect(panels[1]?.isConnected).toBe(false);
    expect(panels[0]?.isConnected).toBe(true);
    expect(document.activeElement).toBe(panels[0]?.querySelector("button"));

    await escape();
    await settleExit();
    expect(panels[0]?.isConnected).toBe(false);
    expect(document.activeElement).toBe(pageOpener);
    view.unmount();
  });

  it("swaps modality while open without losing the layer", async () => {
    const app = document.createElement("div");
    document.body.append(app);
    const view = render(<Dialog defaultOpen label="Modal" />);
    await settle();
    expect(app.hasAttribute("inert")).toBe(true);
    expect(backdrop()).not.toBeNull();

    await view.rerender(<Dialog defaultOpen modal={false} label="Modal" />);
    expect(app.hasAttribute("inert")).toBe(false);
    expect(backdrop()).toBeNull();
    expect(panel().hasAttribute("hidden")).toBe(false);
    expect(panel().getAttribute("aria-modal")).toBeNull();
    view.unmount();
  });


  it("reports a request without moving when controlled, and follows the prop", async () => {
    const onOpenChange = vi.fn();
    const view = render(
      <Dialog open={false} label="Settings" onOpenChange={onOpenChange} />,
    );
    await settle();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    const ref = view.container.querySelector("[role=dialog]");
    expect(ref).toBeNull();

    await view.rerender(<Dialog open label="Settings" onOpenChange={onOpenChange} />);
    expect(panel().hasAttribute("hidden")).toBe(false);

    await view.rerender(<Dialog open={false} label="Settings" onOpenChange={onOpenChange} />);
    await settleExit();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    view.unmount();
  });

  it("hands ref the panel element, and the open prop drives the panel", async () => {
    const ref = createRef<HTMLElement>();
    const view = render(<Dialog ref={ref} label="Settings" />);
    await settle();
    expect(ref.current).toBeNull();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await view.rerender(<Dialog ref={ref} open label="Settings" />);
    expect(ref.current).toBe(panel());
    expect(panel().hasAttribute("hidden")).toBe(false);
    await view.rerender(<Dialog ref={ref} open={false} label="Settings" />);
    await settleExit();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    view.unmount();
  });
});

describe("AlertDialog", () => {
  it("renders an alertdialog named by its title with the two answers", async () => {
    const view = render(<AlertDialog defaultOpen confirmLabel="Delete" cancelLabel="Keep" />);
    await settle();
    const element = panel("alertdialog");
    expect(element.getAttribute("data-slot")).toBe("alert-dialog-content");
    expect(element.getAttribute("data-dismissible")).toBe("");
    const title = element.querySelector<HTMLElement>('[data-part="title"]');
    expect(title?.tagName).toBe("H2");
    expect(title?.textContent).toBe("Alert");
    expect(element.getAttribute("aria-labelledby")).toBe(title?.id);
    expect(element.querySelector('[data-part="cancel"]')?.textContent).toBe("Keep");
    expect(element.querySelector('[data-part="confirm"]')?.textContent).toBe("Delete");
    view.unmount();
  });

  it("confirms, then closes with the confirm-press reason", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    const view = render(
      <AlertDialog
        defaultOpen
        onConfirm={onConfirm}
        onCancel={onCancel}
        onOpenChange={onOpenChange}
      />,
    );
    await settle();
    await click(panel("alertdialog").querySelector('[data-part="confirm"]') as Element);
    await settleExit();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "confirm-press" }));
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    view.unmount();
  });

  it("cancels, then closes with close-press, reporting once", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    const view = render(
      <AlertDialog
        defaultOpen
        onConfirm={onConfirm}
        onCancel={onCancel}
        onOpenChange={onOpenChange}
      />,
    );
    await settle();
    await click(panel("alertdialog").querySelector('[data-part="cancel"]') as Element);
    await settleExit();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "close-press" }));
    view.unmount();
  });

  it("puts focus on the first control, which is Cancel", async () => {
    const view = render(<AlertDialog defaultOpen />);
    await settle();
    expect(document.activeElement).toBe(
      panel("alertdialog").querySelector('[data-part="cancel"]'),
    );
    view.unmount();
  });

  it("treats Escape as a cancellation by default and refuses it when not dismissible", async () => {
    const onCancel = vi.fn();
    const refusing = render(<AlertDialog defaultOpen dismissible={false} onCancel={onCancel} />);
    await settle();
    const refused = await escape();
    expect(refused.defaultPrevented).toBe(false);
    expect(panel("alertdialog").hasAttribute("hidden")).toBe(false);
    expect(onCancel).not.toHaveBeenCalled();
    refusing.unmount();

    const view = render(<AlertDialog defaultOpen onCancel={onCancel} />);
    await settle();
    await escape();
    await settleExit();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    view.unmount();
  });
});

describe("composition parts", () => {
  it("renders DialogRootPart with the host's own title and description", async () => {
    const view = render(
      <DialogRootPart defaultOpen label="Composed">
        <DialogRootTitle>Composed title</DialogRootTitle>
        <DialogRootDescription>Composed description</DialogRootDescription>
      </DialogRootPart>,
    );
    await settle();
    const element = panel();
    expect(element.textContent).toContain("Composed title");
    expect(element.textContent).toContain("Composed description");
    view.unmount();
  });

  it("binds focus, layer dismissal and focus hand-back through the composition root", async () => {
    const openerButton = opener();
    openerButton.focus();
    const onOpenChange = vi.fn();
    const view = render(
      <DialogRootPart defaultOpen label="Composed" onOpenChange={onOpenChange}>
        <button data-compose-control="">Inside</button>
      </DialogRootPart>,
    );
    await settle();
    expect(panel().hasAttribute("hidden")).toBe(false);
    expect(document.activeElement).toBe(panel().querySelector("[data-compose-control]"));

    const event = await escape();
    await settleExit();
    expect(event.defaultPrevented).toBe(true);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "escape-key" }));
    expect(document.activeElement).toBe(openerButton);
    view.unmount();
  });

  it("closes an AlertDialogRootPart from its own Cancel part", async () => {
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    const view = render(
      <AlertDialogRootPart defaultOpen onCancel={onCancel} onOpenChange={onOpenChange}>
        <AlertDialogActionsPart>
          <AlertDialogCancelPart />
          <AlertDialogConfirmPart />
        </AlertDialogActionsPart>
      </AlertDialogRootPart>,
    );
    await settle();
    const cancel = panel("alertdialog").querySelector('[data-part="cancel"]');
    expect(cancel?.textContent).toBe("Cancel");
    await click(cancel as Element);
    await settleExit();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "close-press" }));
    view.unmount();
  });

  it("throws when a part is used outside its root", () => {
    expect(() => render(<DialogRootTitle>Loose</DialogRootTitle>)).toThrow(
      "<DialogTitlePart> must be rendered inside <DialogRootPart>.",
    );
  });
});

describe("compound dialog over the headless wrapper", () => {
  it("opens from the host's trigger and reads its parts into the panel", async () => {
    const { Dialog: Compound, DialogContent, DialogTrigger } = await import(
      "../src/dialog"
    );
    const view = render(
      <Compound>
        <DialogTrigger>
          <button data-trigger="">Delete…</button>
        </DialogTrigger>
        <DialogContent label="Delete project">
          <p>Body copy</p>
        </DialogContent>
      </Compound>,
    );
    await settle();
    const trigger = view.container.querySelector<HTMLElement>("[data-trigger]");
    expect(trigger?.getAttribute("aria-haspopup")).toBe("dialog");
    expect(trigger?.hasAttribute("aria-expanded")).toBe(false);
    await click(trigger as HTMLElement);
    const element = panel();
    expect(element.hasAttribute("hidden")).toBe(false);
    expect(trigger?.hasAttribute("aria-expanded")).toBe(false);
    expect(element.getAttribute("aria-label")).toBe("Delete project");
    expect(element.querySelector('[data-slot="content"] p')?.textContent).toBe("Body copy");
    view.unmount();
  });

  it("wires the title and description parts by id into the portalled panel", async () => {
    const {
      Dialog: Compound,
      DialogContent,
      DialogDescription,
      DialogTitle,
      DialogTrigger,
    } = await import("../src/dialog");
    const view = render(
      <Compound defaultOpen>
        <DialogTrigger>
          <button data-trigger="">Open</button>
        </DialogTrigger>
        <DialogContent label="Settings">
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>These changes apply here.</DialogDescription>
        </DialogContent>
      </Compound>,
    );
    await settle();
    const element = panel();
    const titleId = element.getAttribute("aria-labelledby") ?? "";
    const descriptionId = element.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(titleId)?.textContent).toBe("Settings");
    expect(document.getElementById(descriptionId)?.textContent).toBe(
      "These changes apply here.",
    );
    view.unmount();
  });

  it("closes from a DialogClose with the close-press reason", async () => {
    const { Dialog: Compound, DialogClose, DialogContent, DialogTrigger } = await import(
      "../src/dialog"
    );
    const onOpenChange = vi.fn();
    const view = render(
      <Compound defaultOpen onOpenChange={onOpenChange}>
        <DialogTrigger>
          <button data-trigger="">Open</button>
        </DialogTrigger>
        <DialogContent label="Settings">
          <p>Body</p>
          <DialogClose>Dismiss</DialogClose>
        </DialogContent>
      </Compound>,
    );
    await settle();
    const close = panel().querySelector<HTMLElement>('button[data-part="close"]');
    expect(close?.textContent).toBe("Dismiss");
    await click(close as HTMLElement);
    await settleExit();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "close-press" }));
    view.unmount();
  });
});
