// The dialog family kernel of batch B18: dialog and alert-dialog on
// definePrimitive.
//
// These tests drive the primitives directly — no React, no Solid — because the
// policy lives here: the controlled fold, the deferred dismissal, the reasoned
// reports, the alert's two answers, the generated/ids, and the phase hooks the
// adapters report. The adapters are tested where the elements are.

import { describe, expect, it, vi } from "vite-plus/test";
import type { ChangeDetails } from "../src/kernel/details";
import {
  alertDialogPrimitive,
  dialogPrimitive,
} from "../src/primitives/dialog";

describe("dialogPrimitive markup", () => {
  it("renders a closed panel that is hidden, labelled and a focus landing site", () => {
    const instance = dialogPrimitive({});
    const root = instance.part("root");
    expect(root?.tag).toBe("div");
    expect(root?.attrs["role"]).toBe("dialog");
    expect(root?.attrs["data-slot"]).toBe("dialog-content");
    expect(root?.attrs["aria-modal"]).toBe("true");
    expect(root?.attrs["aria-label"]).toBe("Dialog");
    expect(root?.attrs["aria-labelledby"]).toBeUndefined();
    expect(root?.attrs["tabindex"]).toBe(-1);
    expect(root?.attrs["data-state"]).toBe("closed");
    expect(root?.attrs["data-role"]).toBe("dialog");
    expect(root?.attrs["data-modal"]).toBe("");
    expect(root?.attrs["data-dismissible"]).toBe("");
    expect(root?.attrs["hidden"]).toBe(true);
    expect(String(root?.attrs["id"])).toMatch(/^bevelo-dialog-\d+$/u);
    instance.dispose();
  });

  it("opens on defaultOpen with the state a stylesheet reads", () => {
    const instance = dialogPrimitive({ defaultOpen: true });
    const root = instance.part("root");
    expect(root?.attrs["data-state"]).toBe("open");
    expect(root?.attrs["hidden"]).toBeUndefined();
    expect(root?.state).toMatchObject({ open: true, showing: true, state: "open" });
    instance.dispose();
  });

  it("wires the description by id and uses a host id as the prefix", () => {
    const instance = dialogPrimitive({ id: "signin", description: "Use your account." });
    expect(instance.part("root")?.attrs["id"]).toBe("signin");
    expect(instance.part("root")?.attrs["aria-describedby"]).toBe("signin-description");
    const description = instance.part("description");
    expect(description?.tag).toBe("p");
    expect(description?.attrs["id"]).toBe("signin-description");
    expect(description?.attrs["data-part"]).toBe("description");
    expect(description?.attrs["data-slot"]).toBe("dialog-description");
    expect(description?.state).toMatchObject({ text: "Use your account." });

    // A host id stays live across updates.
    instance.update({ id: "renamed" });
    expect(instance.part("root")?.attrs["id"]).toBe("renamed");
    expect(instance.part("root")?.attrs["aria-describedby"]).toBe("renamed-description");
    instance.dispose();
  });

  it("publishes the content and panel-body slots in both states", () => {
    const instance = dialogPrimitive({});
    expect(instance.part("content")?.attrs["data-slot"]).toBe("content");
    const panel = instance.part("panel");
    expect(panel?.attrs["data-slot"]).toBe("panel-content");
    expect(panel?.attrs["style"]).toBe("display: contents");
    instance.dispose();
  });

  it("generates distinct ids and an id from the adapter's seed", () => {
    const first = dialogPrimitive({});
    const second = dialogPrimitive({});
    expect(first.part("root")?.attrs["id"]).not.toBe(second.part("root")?.attrs["id"]);
    first.dispose();
    second.dispose();

    const seeded = dialogPrimitive({ idSeed: "r3" });
    expect(seeded.part("root")?.attrs["id"]).toBe("bevelo-dialog-r3");
    expect(seeded.part("description")).toBeUndefined();
    seeded.dispose();
  });

  it("never renders a title for a plain dialog: the host owns its heading", () => {
    const instance = dialogPrimitive({ label: "Settings" });
    expect(instance.part("title")).toBeUndefined();
    expect(instance.part("root")?.attrs["aria-label"]).toBe("Settings");
    instance.dispose();
  });
});

describe("dialogPrimitive backdrop and phases", () => {
  it("renders a modal backdrop with the panel's state", () => {
    const instance = dialogPrimitive({ defaultOpen: true });
    const backdrop = instance.part("backdrop");
    expect(backdrop?.tag).toBe("div");
    expect(backdrop?.attrs["data-dialog-backdrop"]).toBe("");
    expect(backdrop?.attrs["data-slot"]).toBe("dialog-backdrop");
    expect(backdrop?.attrs["aria-hidden"]).toBe("true");
    expect(backdrop?.attrs["data-state"]).toBe("open");
    expect(backdrop?.attrs["hidden"]).toBeUndefined();
    expect(backdrop?.on).toEqual({});
    instance.dispose();
  });

  it("has no backdrop when not modal", () => {
    const instance = dialogPrimitive({ defaultOpen: true, modal: false });
    expect(instance.part("backdrop")).toBeUndefined();
    expect(instance.part("root")?.attrs["aria-modal"]).toBeUndefined();
    expect(instance.part("root")?.attrs["data-modal"]).toBeUndefined();
    instance.dispose();
  });

  it("keeps a closing panel and backdrop painted until the phase settles", () => {
    const instance = dialogPrimitive({ defaultOpen: true });
    instance.api.close();
    let root = instance.part("root");
    expect(root?.attrs["data-state"]).toBe("closed");
    expect(root?.attrs["hidden"]).toBe(true);
    expect(root?.state).toMatchObject({ showing: false });

    // The adapter reports the exit it observed; the panel keeps its element (and
    // the deferred hidden) for the length of the animation.
    instance.api.setPanelPhase("exiting");
    instance.api.setBackdropPhase("exiting");
    root = instance.part("root");
    expect(root?.attrs["data-ending-style"]).toBe("");
    expect(root?.attrs["inert"]).toBe("");
    expect(root?.attrs["hidden"]).toBeUndefined();
    expect(root?.state).toMatchObject({ showing: true });
    const backdrop = instance.part("backdrop");
    expect(backdrop?.attrs["data-ending-style"]).toBe("");
    expect(backdrop?.attrs["hidden"]).toBeUndefined();

    instance.api.setPanelPhase("idle");
    instance.api.setBackdropPhase("idle");
    expect(instance.part("root")?.attrs["hidden"]).toBe(true);
    expect(instance.part("root")?.attrs["data-ending-style"]).toBeUndefined();
    expect(instance.part("backdrop")?.attrs["hidden"]).toBe(true);
    instance.dispose();
  });

  it("renders the entry hooks the adapter reports", () => {
    const instance = dialogPrimitive({ defaultOpen: true });
    instance.api.setPanelPhase("entering");
    expect(instance.part("root")?.attrs["data-starting-style"]).toBe("");
    expect(instance.part("root")?.attrs["hidden"]).toBeUndefined();
    instance.dispose();
  });
});

describe("dialogPrimitive open graph and reports", () => {
  it("opens, closes and toggles an uncontrolled dialog, reporting the reason", () => {
    const onOpenChange = vi.fn();
    const instance = dialogPrimitive({ onOpenChange });
    expect(instance.api.isOpen()).toBe(false);
    instance.api.open();
    expect(instance.api.isOpen()).toBe(true);
    expect(onOpenChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: "imperative" }));
    instance.api.toggle();
    expect(instance.api.isOpen()).toBe(false);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "imperative" }));
    instance.dispose();
  });

  it("does not report a request that changes nothing", () => {
    const onOpenChange = vi.fn();
    const instance = dialogPrimitive({ onOpenChange });
    instance.api.close();
    instance.api.open();
    instance.api.open();
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    instance.dispose();
  });

  it("treats a controlled open as the truth and only reports requests", () => {
    const onOpenChange = vi.fn();
    const instance = dialogPrimitive({ open: false, onOpenChange });
    instance.api.open();
    // The host's value is the truth: the panel is still closed.
    expect(instance.api.isOpen()).toBe(false);
    expect(instance.part("root")?.attrs["data-state"]).toBe("closed");
    expect(onOpenChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: "imperative" }));

    instance.update({ open: true });
    expect(instance.part("root")?.attrs["data-state"]).toBe("open");
    instance.update({ open: false });
    expect(instance.part("root")?.attrs["data-state"]).toBe("closed");
    instance.dispose();
  });

  it("keeps a controlled value when the host stops resending it", () => {
    const onOpenChange = vi.fn();
    const instance = dialogPrimitive({ open: true, onOpenChange });
    instance.update({ open: undefined });
    // Core latches a controlled field: the last host value stays until the host
    // sends another, and a local close cannot take it over.
    instance.api.close();
    expect(instance.api.isOpen()).toBe(true);
    expect(onOpenChange).toHaveBeenCalledWith(false, expect.objectContaining({ reason: "imperative" }));
    instance.dispose();
  });
});

describe("dialogPrimitive plain input facts", () => {
  it("uses the adapter-supplied input source and does not carry a DOM event", () => {
    const onOpenChange = vi.fn();
    const instance = dialogPrimitive({ onOpenChange });
    instance.api.open("imperative", { source: "keyboard" });
    const details = onOpenChange.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(details["source"]).toBe("keyboard");
    expect("event" in details).toBe(false);
    instance.dispose();
  });

  it("reports a refused dismissal with the adapter-supplied source", () => {
    const onDismissAttempt = vi.fn();
    const instance = dialogPrimitive({ defaultOpen: true, dismissible: false, onDismissAttempt });
    expect(instance.api.dismiss("escape-key", { source: "keyboard" })).toBe(false);
    const details = onDismissAttempt.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(details["source"]).toBe("keyboard");
    expect("event" in details).toBe(false);
    instance.dispose();
  });
});

describe("dialogPrimitive dismissal", () => {
  it("dismisses with the gesture's own reason when dismissible", () => {
    const onOpenChange = vi.fn();
    const instance = dialogPrimitive({ defaultOpen: true, onOpenChange });
    expect(instance.api.dismiss("escape-key")).toBe(true);
    expect(instance.api.isOpen()).toBe(false);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "escape-key" }));

    const outside = dialogPrimitive({ defaultOpen: true, onOpenChange });
    expect(outside.api.dismiss("outside-press")).toBe(true);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "outside-press" }));
    instance.dispose();
    outside.dispose();
  });

  it("defers a dismissal when not dismissible: nothing closes, nothing is reported", () => {
    const onOpenChange = vi.fn();
    const instance = dialogPrimitive({ defaultOpen: true, dismissible: false, onOpenChange });
    expect(instance.api.dismiss("escape-key")).toBe(false);
    expect(instance.api.dismiss("outside-press")).toBe(false);
    expect(instance.api.isOpen()).toBe(true);
    expect(onOpenChange).not.toHaveBeenCalled();
    instance.dispose();
  });
});

describe("alertDialogPrimitive", () => {
  it("renders an alertdialog named by its visible title", () => {
    const instance = alertDialogPrimitive({ defaultOpen: true });
    const root = instance.part("root");
    expect(root?.attrs["role"]).toBe("alertdialog");
    expect(root?.attrs["data-role"]).toBe("alertdialog");
    expect(root?.attrs["data-slot"]).toBe("alert-dialog-content");
    expect(root?.attrs["aria-modal"]).toBe("true");
    expect(root?.attrs["data-dismissible"]).toBe("");
    expect(root?.attrs["aria-label"]).toBeUndefined();

    const title = instance.part("title");
    expect(title?.tag).toBe("h2");
    expect(title?.attrs["data-part"]).toBe("title");
    expect(title?.attrs["data-slot"]).toBe("alert-dialog-title");
    expect(title?.state).toMatchObject({ label: "Alert" });
    expect(root?.attrs["aria-labelledby"]).toBe(title?.attrs["id"]);
    instance.dispose();
  });

  it("renders the decision's two buttons with the host's labels", () => {
    const instance = alertDialogPrimitive({
      defaultOpen: true,
      cancelLabel: "Keep",
      confirmLabel: "Delete",
    });
    expect(instance.part("actions")?.attrs["data-part"]).toBe("actions");
    const cancel = instance.part("cancel");
    expect(cancel?.tag).toBe("button");
    expect(cancel?.attrs).toMatchObject({
      type: "button",
      "data-part": "cancel",
      "data-slot": "alert-dialog-close",
      "data-action": "cancel",
    });
    expect(cancel?.state).toMatchObject({ label: "Keep" });
    const confirm = instance.part("confirm");
    expect(confirm?.attrs).toMatchObject({
      type: "button",
      "data-part": "confirm",
      "data-action": "confirm",
    });
    expect(confirm?.state).toMatchObject({ label: "Delete" });
    instance.dispose();
  });

  it("confirms with its own close reason", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    const instance = alertDialogPrimitive({ defaultOpen: true, onConfirm, onCancel, onOpenChange });
    const click = instance.part("confirm")?.on["click"];
    click?.(new Event("click"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "confirm-press" }));
    instance.dispose();
  });

  it("reports onCancel after onOpenChange, for the Cancel button and Escape alike", () => {
    for (const run of [
      (i: ReturnType<typeof alertDialogPrimitive>) => i.part("cancel")?.on["click"]?.(new Event("click")),
      (i: ReturnType<typeof alertDialogPrimitive>) => i.api.dismiss("escape-key"),
    ]) {
      const calls: string[] = [];
      const instance = alertDialogPrimitive({
        defaultOpen: true,
        dismissible: true,
        onCancel: () => calls.push("cancel"),
        onOpenChange: () => calls.push("open-change"),
      });
      run(instance);
      expect(calls).toEqual(["open-change", "cancel"]);
      instance.dispose();
    }
  });

  it("does not report onCancel when the dismissal does not go ahead", () => {
    const onCancel = vi.fn();
    const closed = alertDialogPrimitive({ dismissible: true, onCancel });
    expect(closed.api.dismiss("escape-key")).toBe(false);
    closed.part("cancel")?.on["click"]?.(new Event("click"));
    expect(onCancel).not.toHaveBeenCalled();
    closed.dispose();

    const vetoed = alertDialogPrimitive({
      defaultOpen: true,
      dismissible: true,
      onCancel,
      onOpenChange: (_open, details) => details.cancel(),
    });
    expect(vetoed.api.dismiss("escape-key")).toBe(false);
    vetoed.part("cancel")?.on["click"]?.(new Event("click"));
    expect(vetoed.api.isOpen()).toBe(true);
    expect(onCancel).not.toHaveBeenCalled();
    vetoed.dispose();
  });

  it("reports onCancel for a controlled dialog once onOpenChange(false) went uncanceled", () => {
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    const instance = alertDialogPrimitive({ open: true, dismissible: true, onCancel, onOpenChange });
    expect(instance.api.dismiss("escape-key")).toBe(true);
    expect(onOpenChange).toHaveBeenCalledWith(false, expect.objectContaining({ reason: "escape-key" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    instance.dispose();
  });

  it("cancels, then closes with close-press, reporting the cancellation once", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    const instance = alertDialogPrimitive({ defaultOpen: true, onConfirm, onCancel, onOpenChange });
    instance.part("cancel")?.on["click"]?.(new Event("click"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "close-press" }));
    instance.dispose();
  });

  it("refuses an outside press and closes on Escape as a cancellation", () => {
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    const onDismissAttempt = vi.fn();
    const instance = alertDialogPrimitive({ defaultOpen: true, onCancel, onOpenChange, onDismissAttempt });
    expect(instance.api.dismiss("outside-press")).toBe(false);
    expect(instance.api.isOpen()).toBe(true);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(onDismissAttempt).toHaveBeenCalledWith(expect.objectContaining({ reason: "outside-press" }));
    expect(instance.api.dismiss("escape-key")).toBe(true);
    expect(instance.api.isOpen()).toBe(false);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "escape-key" }));
    instance.dispose();

    const refusing = alertDialogPrimitive({ defaultOpen: true, dismissible: false });
    expect(refusing.api.dismiss("escape-key")).toBe(false);
    expect(refusing.api.isOpen()).toBe(true);
    refusing.dispose();
  });

  it("lets the host cancel a close through details", () => {
    const onOpenChange = vi.fn((_open: boolean, details: ChangeDetails<string>) => {
      details.cancel();
    });
    const instance = dialogPrimitive({ defaultOpen: true, onOpenChange });
    instance.api.close();
    expect(instance.api.isOpen()).toBe(true);
    instance.dispose();
  });

  it("reports a refused dismissal through onDismissAttempt", () => {
    const onDismissAttempt = vi.fn();
    const instance = dialogPrimitive({
      defaultOpen: true,
      dismissible: false,
      onDismissAttempt,
    });
    expect(instance.api.dismiss("escape-key")).toBe(false);
    expect(instance.api.isOpen()).toBe(true);
    expect(onDismissAttempt).toHaveBeenCalledWith(
      expect.objectContaining({ reason: "escape-key" }),
    );
    instance.dispose();
  });

  it("shows the description it is given", () => {
    const instance = alertDialogPrimitive({ defaultOpen: true, description: "This cannot be undone." });
    const systemId = instance.part("root")?.attrs["aria-describedby"];
    expect(instance.part("description")?.attrs["id"]).toBe(systemId);
    expect(instance.part("description")?.state).toMatchObject({ text: "This cannot be undone." });
    instance.dispose();
  });
});
