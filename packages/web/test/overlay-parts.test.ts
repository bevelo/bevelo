// Declarative companion Web Components: `<bevelo-dialog-trigger for="...">`,
// `<bevelo-dialog-close action="..." waitUntil>`, `<bevelo-alert-dialog>`, and
// `<bevelo-popover-trigger for="...">`.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  UiAlertDialogCloseElement,
  UiAlertDialogElement,
  UiAlertDialogTriggerElement,
} from "../src/elements/alert-dialog";
import {
  UiDialogCloseElement,
  UiDialogElement,
  UiDialogTriggerElement,
} from "../src/elements/dialog";
import { UiPopoverElement, UiPopoverTriggerElement } from "../src/elements/popover";

afterEach(() => {
  document.body.innerHTML = "";
  for (const node of document.querySelectorAll("[data-portal]")) node.remove();
});

describe("declarative Web overlay trigger and close parts", () => {
  it("opens a referenced dialog with bevelo-dialog-trigger[for] and syncs ARIA", () => {
    const trigger = new UiDialogTriggerElement();
    trigger.setAttribute("for", "ext-dlg");
    trigger.textContent = "Open settings";

    const dialog = new UiDialogElement();
    dialog.id = "ext-dlg";
    dialog.setAttribute("label", "Settings");

    const insideClose = new UiDialogCloseElement();
    insideClose.textContent = "Close";
    dialog.append(insideClose);

    document.body.append(trigger, dialog);
    flush();

    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("aria-controls")).toBe("ext-dlg");

    trigger.click();
    flush();
    expect(dialog.api.isOpen()).toBe(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    // Works via portalHostOf lookup even though slot nodes moved into [data-portal].
    insideClose.click();
    flush();
    expect(dialog.api.isOpen()).toBe(false);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("keeps dialog open and marks close button pending during waitUntil(promise)", async () => {
    const dialog = new UiDialogElement();
    dialog.id = "async-dlg";
    dialog.setAttribute("default-open", "");

    const closeBtn = new UiDialogCloseElement();
    closeBtn.setAttribute("for", "async-dlg");
    closeBtn.setAttribute("action", "save");
    closeBtn.textContent = "Save";

    let resolveSave!: () => void;
    closeBtn.addEventListener("bevelo-action", (event) => {
      const detail = (event as CustomEvent<{ action: string; waitUntil(p: Promise<unknown>): void }>).detail;
      expect(detail.action).toBe("save");
      detail.waitUntil(
        new Promise<void>((resolve) => {
          resolveSave = resolve;
        }),
      );
    });

    document.body.append(dialog, closeBtn);
    flush();
    expect(dialog.api.isOpen()).toBe(true);

    closeBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(closeBtn.hasAttribute("data-pending")).toBe(true);
    expect(closeBtn.getAttribute("aria-busy")).toBe("true");
    expect(dialog.api.isOpen()).toBe(true);

    resolveSave();
    await new Promise((resolve) => setTimeout(resolve, 0));
    flush();
    expect(closeBtn.hasAttribute("data-pending")).toBe(false);
    expect(dialog.api.isOpen()).toBe(false);
  });

  it("supports UiAlertDialogElement with confirm/cancel close parts and UiPopoverTriggerElement", () => {
    const onConfirm = vi.fn();
    const trigger = new UiAlertDialogTriggerElement();
    trigger.setAttribute("for", "confirm-dlg");
    const nativeBtn = document.createElement("button");
    nativeBtn.textContent = "Delete";
    trigger.append(nativeBtn);

    const alertDlg = new UiAlertDialogElement();
    alertDlg.id = "confirm-dlg";
    alertDlg.setAttribute("label", "Confirm delete");
    alertDlg.setAttribute("description", "Irreversible action");
    alertDlg.addEventListener("bevelo-confirm", onConfirm);

    const confirmClose = new UiAlertDialogCloseElement();
    confirmClose.setAttribute("action", "confirm");
    confirmClose.textContent = "Yes";
    alertDlg.append(confirmClose);

    document.body.append(trigger, alertDlg);
    flush();

    nativeBtn.click();
    flush();
    expect(alertDlg.api.isOpen()).toBe(true);

    confirmClose.click();
    flush();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(alertDlg.api.isOpen()).toBe(false);

    const popTrigger = new UiPopoverTriggerElement();
    popTrigger.setAttribute("for", "ext-pop");
    popTrigger.textContent = "Toggle pop";
    const pop = new UiPopoverElement();
    pop.id = "ext-pop";
    pop.textContent = "Body";
    document.body.append(popTrigger, pop);
    flush();

    popTrigger.click();
    flush();
    expect(pop.api.isOpen()).toBe(true);
    popTrigger.click();
    flush();
    expect(pop.api.isOpen()).toBe(false);
  });

  it("handles Space activation, rejected waitUntil, preventDefault, cancel, disabled, for-change, and static render", async () => {
    expect(
      UiDialogTriggerElement.render({ for: "dlg-1", disabled: true, empty: false, title: 'a"b<c&d' }, { hydrate: true }),
    ).toContain('hydrate for="dlg-1" disabled');
    expect(UiDialogCloseElement.render()).toBe("<bevelo-dialog-close></bevelo-dialog-close>");

    const dlg1 = new UiDialogElement();
    dlg1.id = "dlg-1";
    const dlg2 = new UiDialogElement();
    dlg2.id = "dlg-2";
    const trig = new UiDialogTriggerElement();
    trig.setAttribute("for", "dlg-1");
    trig.textContent = "Trig";
    document.body.append(dlg1, dlg2, trig);
    flush();

    trig.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(dlg1.api.isOpen()).toBe(false);

    trig.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }));
    flush();
    expect(dlg1.api.isOpen()).toBe(true);

    trig.setAttribute("for", "dlg-2");
    expect(trig.getAttribute("aria-controls")).toBe("dlg-2");

    trig.setAttribute("disabled", "");
    trig.click();
    expect(dlg2.api.isOpen()).toBe(false);
    trig.removeAttribute("disabled");
    trig.click();
    flush();
    expect(dlg2.api.isOpen()).toBe(true);

    const cancelClose = new UiDialogCloseElement();
    cancelClose.setAttribute("for", "dlg-2");
    cancelClose.setAttribute("action", "cancel");
    cancelClose.textContent = "Cancel";
    document.body.append(cancelClose);

    // Cancelable bevelo-action with preventDefault prevents closing
    const preventOnce = (e: Event) => e.preventDefault();
    cancelClose.addEventListener("bevelo-action", preventOnce, { once: true });
    cancelClose.click();
    flush();
    expect(dlg2.api.isOpen()).toBe(true);

    // Rejected waitUntil clears busy/pending and keeps dialog open
    cancelClose.addEventListener(
      "bevelo-action",
      (e) => {
        (e as CustomEvent<{ waitUntil(p: Promise<unknown>): void }>).detail.waitUntil(Promise.reject(new Error("fail")));
      },
      { once: true },
    );
    cancelClose.click();
    expect(cancelClose.hasAttribute("data-pending")).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(cancelClose.hasAttribute("data-pending")).toBe(false);
    expect(dlg2.api.isOpen()).toBe(true);

    // Clicking with action=cancel closes normally
    cancelClose.click();
    flush();
    expect(dlg2.api.isOpen()).toBe(false);

    // Missing target is safe no-op
    const orphanClose = new UiDialogCloseElement();
    orphanClose.setAttribute("for", "non-existent");
    document.body.append(orphanClose);
    orphanClose.click();
    orphanClose.remove();
    trig.remove();
  });
});
