// The dialog family on the Solid headless adapter.
//
// These tests are about the seam the primitive cannot own: the portal, the
// backdrop, the layer's dismissal and focus hand-back, the controlled open value
// and the composition parts. The primitive's own policy is covered in
// packages/core/test/primitives-dialog.test.ts.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { PRESENCE_TIMEOUT } from "@bevelo/core";
import type { ChangeDetails } from "@bevelo/core";
import type { PrimitiveDialogApi as DialogApi } from "@bevelo/core/primitives/dialog";
import { AlertDialog } from "../src/alert-dialog";
import { Dialog } from "../src/dialog";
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

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

async function settle(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

/** Waits for a closing layer's deferred removal. */
async function settleExit(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, PRESENCE_TIMEOUT + 20));
  await settle();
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

async function escape(): Promise<KeyboardEvent> {
  const event = new KeyboardEvent("keydown", {
    key: "Escape",
    bubbles: true,
    cancelable: true,
  });
  document.body.dispatchEvent(event);
  await settle();
  return event;
}

async function pressOutside(target: Element = document.body): Promise<MouseEvent> {
  // jsdom has no PointerEvent; the platform listens for the type.
  const event = new MouseEvent("pointerdown", {
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  target.dispatchEvent(event);
  target.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, cancelable: true, composed: true }));
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true }));
  await settle();
  return event;
}

async function click(element: Element): Promise<void> {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  await settle();
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  for (const root of document.querySelectorAll<HTMLElement>("[data-ui-layer-root]")) {
    root.replaceChildren();
    root.remove();
  }
  document.body.innerHTML = "";
});

describe("Dialog rendering", () => {
  it("portals a closed panel into the layer root as a hidden dialog", async () => {
    renderView(() => <Dialog label="Settings" />);
    await settle();
    const element = panel();
    expect(element.getAttribute("data-slot")).toBe("dialog-content");
    expect(element.getAttribute("aria-label")).toBe("Settings");
    expect(element.getAttribute("aria-modal")).toBe("true");
    expect(element.getAttribute("tabindex")).toBe("-1");
    expect(element.getAttribute("data-state")).toBe("closed");
    expect(element.hasAttribute("hidden")).toBe(true);
    expect(element.closest("[data-ui-layer-root]")).not.toBeNull();
  });

  it("renders the backdrop for a modal dialog and drops it when not modal", async () => {
    renderView(() => <Dialog defaultOpen label="Settings" />);
    await settle();
    expect(panel().hasAttribute("hidden")).toBe(false);
    const dim = backdrop();
    expect(dim).not.toBeNull();
    expect(dim?.closest("[data-ui-layer-root]")).not.toBeNull();
    expect(dim?.hasAttribute("hidden")).toBe(false);
    // The backdrop's portal is created before the panel's, so it paints under it.
    expect(
      (dim as Node).compareDocumentPosition(panel()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    dispose?.();
    dispose = undefined;
    document.body.innerHTML = "";

    renderView(() => <Dialog defaultOpen modal={false} label="Floating" />);
    await settle();
    expect(backdrop()).toBeNull();
    expect(panel().getAttribute("aria-modal")).toBeNull();
  });

  it("renders a description tree after the generated chrome", async () => {
    renderView(() => (
      <Dialog
        defaultOpen
        label="From a tree"
        description="Supporting text"
        children={[{ tag: "p", children: ["Body copy"] }]}
      />
    ));
    await settle();
    const element = panel();
    expect(element.textContent).toContain("Supporting text");
    expect(element.textContent).toContain("Body copy");
    const describedBy = element.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(describedBy)?.textContent).toBe("Supporting text");
  });

  it("renders Solid nodes in the content slot", async () => {
    renderView(() => (
      <Dialog defaultOpen label="Announcement">
        <p>Releases ship on Fridays.</p>
      </Dialog>
    ));
    await settle();
    expect(
      panel().querySelector('[data-slot="content"] p')?.textContent,
    ).toBe("Releases ship on Fridays.");
  });

  it("wires a host id through the panel and the description", async () => {
    renderView(() => (
      <Dialog
        defaultOpen
        id="signin"
        label="Sign in"
        description="Use the account you already have."
      />
    ));
    await settle();
    const element = panel();
    expect(element.getAttribute("id")).toBe("signin");
    expect(element.getAttribute("aria-describedby")).toBe("signin-description");
    expect(document.getElementById("signin-description")?.textContent).toBe(
      "Use the account you already have.",
    );
  });
});

describe("Dialog layer and dismissal", () => {
  it("closes on Escape with the reason and returns focus to the opener", async () => {
    const openerButton = opener();
    openerButton.focus();
    const onOpenChange = vi.fn();
    const box: { current: { api: DialogApi; element: HTMLElement | null } | null } = {
      current: null,
    };
    renderView(() => (
      <Dialog
        label="Settings"
        onOpenChange={onOpenChange}
        ref={(value) => {
          box.current = value;
        }}
      >
        <button>Inside</button>
      </Dialog>
    ));
    await settle();
    box.current?.api.open();
    await settle();
    expect(panel().hasAttribute("hidden")).toBe(false);
    expect(document.activeElement).toBe(panel().querySelector("button"));

    const event = await escape();
    await settleExit();
    expect(event.defaultPrevented).toBe(true);
    expect(panel().hasAttribute("hidden")).toBe(true);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "escape-key" }));
    const details = onOpenChange.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(details["source"]).toBe("keyboard");
    expect("event" in details).toBe(false);
    expect(document.activeElement).toBe(openerButton);
  });

  it("closes on a press outside the panel and swallows it", async () => {
    const onOpenChange = vi.fn();
    renderView(() => <Dialog defaultOpen label="Settings" onOpenChange={onOpenChange} />);
    await settle();
    const outside = document.createElement("div");
    document.body.append(outside);
    const event = await pressOutside(outside);
    await settleExit();
    expect(event.defaultPrevented).toBe(true);
    expect(panel().hasAttribute("hidden")).toBe(true);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "outside-press" }));
    const details = onOpenChange.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(details["source"]).toBe("mouse");
    expect("event" in details).toBe(false);
  });

  it("closes on a press on the backdrop", async () => {
    renderView(() => <Dialog defaultOpen label="Settings" />);
    await settle();
    const dim = backdrop();
    if (dim === null) {
      throw new Error("no backdrop");
    }
    await pressOutside(dim);
    await settleExit();
    expect(panel().hasAttribute("hidden")).toBe(true);
  });

  it("defers Escape and outside presses when not dismissible", async () => {
    const onOpenChange = vi.fn();
    renderView(() => (
      <Dialog defaultOpen dismissible={false} label="Unsaved" onOpenChange={onOpenChange} />
    ));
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
  });

  it("focuses the panel itself when initialFocus is panel", async () => {
    renderView(() => <Dialog defaultOpen initialFocus="panel" label="Panel" />);
    await settle();
    expect(document.activeElement).toBe(panel());
  });

  it("leaves focus alone when initialFocus is none", async () => {
    const previous = opener();
    previous.focus();
    renderView(() => <Dialog defaultOpen initialFocus="none" label="None" />);
    await settle();
    expect(document.activeElement).toBe(previous);
  });
});

describe("Dialog controlled open and ref", () => {
  it("follows the host's open value and reports requests", async () => {
    const [open, setOpen] = createSignal(false);
    const onOpenChange = vi.fn((next: boolean, _details: ChangeDetails<string>) => {
      setOpen(next);
    });
    renderView(() => (
      <Dialog open={open()} label="Settings" onOpenChange={onOpenChange} />
    ));
    await settle();
    expect(panel().hasAttribute("hidden")).toBe(true);
    setOpen(true);
    await settle();
    expect(panel().hasAttribute("hidden")).toBe(false);
    await escape();
    await settleExit();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "escape-key" }));
    expect(panel().hasAttribute("hidden")).toBe(true);
  });

  it("exposes the instance-shaped ref the examples read", async () => {
    const box: { current: { api: DialogApi; element: HTMLElement | null } | null } = {
      current: null,
    };
    renderView(() => (
      <Dialog
        label="Settings"
        ref={(value) => {
          box.current = value;
        }}
      />
    ));
    await settle();
    expect(box.current?.element).toBe(panel());
    box.current?.api.open();
    await settle();
    expect(panel().hasAttribute("hidden")).toBe(false);
    box.current?.api.close();
    await settleExit();
    expect(panel().hasAttribute("hidden")).toBe(true);
  });
});

describe("AlertDialog", () => {
  it("renders an alertdialog named by its title with the two answers", async () => {
    renderView(() => (
      <AlertDialog defaultOpen confirmLabel="Delete" cancelLabel="Keep" />
    ));
    await settle();
    const element = panel("alertdialog");
    expect(element.getAttribute("data-slot")).toBe("alert-dialog-content");
    expect(element.getAttribute("data-dismissible")).toBeNull();
    const title = element.querySelector<HTMLElement>('[data-part="title"]');
    expect(title?.tagName).toBe("H2");
    expect(title?.textContent).toBe("Alert");
    expect(element.getAttribute("aria-labelledby")).toBe(title?.id);
    expect(element.querySelector('[data-part="cancel"]')?.textContent).toBe("Keep");
    expect(element.querySelector('[data-part="confirm"]')?.textContent).toBe("Delete");
  });

  it("confirms, then closes with the confirm-press reason", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    renderView(() => (
      <AlertDialog
        defaultOpen
        onConfirm={onConfirm}
        onCancel={onCancel}
        onOpenChange={onOpenChange}
      />
    ));
    await settle();
    await click(panel("alertdialog").querySelector('[data-part="confirm"]') as Element);
    await settleExit();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "confirm-press" }));
    expect(panel("alertdialog").hasAttribute("hidden")).toBe(true);
  });

  it("cancels, then closes with close-press, reporting once", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    renderView(() => (
      <AlertDialog
        defaultOpen
        onConfirm={onConfirm}
        onCancel={onCancel}
        onOpenChange={onOpenChange}
      />
    ));
    await settle();
    await click(panel("alertdialog").querySelector('[data-part="cancel"]') as Element);
    await settleExit();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "close-press" }));
  });

  it("puts focus on the first control, which is Cancel", async () => {
    renderView(() => <AlertDialog defaultOpen />);
    await settle();
    expect(document.activeElement).toBe(
      panel("alertdialog").querySelector('[data-part="cancel"]'),
    );
  });

  it("defers Escape by default and treats it as a cancellation when dismissible", async () => {
    const onCancel = vi.fn();
    renderView(() => <AlertDialog defaultOpen onCancel={onCancel} />);
    await settle();
    const deferred = await escape();
    expect(deferred.defaultPrevented).toBe(false);
    expect(panel("alertdialog").hasAttribute("hidden")).toBe(false);
    expect(onCancel).not.toHaveBeenCalled();

    dispose?.();
    dispose = undefined;
    document.body.innerHTML = "";
    renderView(() => <AlertDialog defaultOpen dismissible onCancel={onCancel} />);
    await settle();
    await escape();
    await settleExit();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(panel("alertdialog").hasAttribute("hidden")).toBe(true);
  });
});

describe("composition parts", () => {
  it("renders a DialogRootPart's own title and description parts in its panel", async () => {
    renderView(() => (
      <DialogRootPart defaultOpen label="Composed">
        <DialogRootTitle>Composed title</DialogRootTitle>
        <DialogRootDescription>Composed description</DialogRootDescription>
      </DialogRootPart>
    ));
    await settle();
    const element = panel();
    expect(element.textContent).toContain("Composed title");
    expect(element.textContent).toContain("Composed description");
  });

  it("binds focus, layer dismissal and focus hand-back through the composition root", async () => {
    const openerButton = opener();
    openerButton.focus();
    const onOpenChange = vi.fn();
    renderView(() => (
      <DialogRootPart defaultOpen label="Composed" onOpenChange={onOpenChange}>
        <button data-compose-control="">Inside</button>
      </DialogRootPart>
    ));
    await settle();
    expect(panel().hasAttribute("hidden")).toBe(false);
    expect(document.activeElement).toBe(panel().querySelector("[data-compose-control]"));

    const event = await escape();
    await settleExit();
    expect(event.defaultPrevented).toBe(true);
    expect(panel().hasAttribute("hidden")).toBe(true);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "escape-key" }));
    expect(document.activeElement).toBe(openerButton);
  });

  it("closes an AlertDialogRootPart from its own Cancel part", async () => {
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    renderView(() => (
      <AlertDialogRootPart defaultOpen onCancel={onCancel} onOpenChange={onOpenChange}>
        <AlertDialogActionsPart>
          <AlertDialogCancelPart />
          <AlertDialogConfirmPart />
        </AlertDialogActionsPart>
      </AlertDialogRootPart>
    ));
    await settle();
    const cancel = document.querySelector<HTMLElement>('[data-part="cancel"]');
    expect(cancel?.textContent).toBe("Cancel");
    await click(cancel as Element);
    await settleExit();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "close-press" }));
  });

  it("throws when a part is used outside its root", () => {
    expect(() => renderView(() => <DialogRootTitle>Loose</DialogRootTitle>)).toThrow(
      "<DialogTitlePart> must be rendered inside <DialogRootPart>.",
    );
  });
});
