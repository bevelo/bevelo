// The alert dialog's decision contract in svelte: it is modal by default, not
// dismissible, opens onto Cancel, and reports which answer closed it.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { PRESENCE_TIMEOUT } from "@bevelo/core";
import AlertDialog from "../src/alert-dialog.svelte";

const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});
const tick = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  flushSync();
};
const settleExit = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, PRESENCE_TIMEOUT + 20));
  flushSync();
};
async function mountAlert(props: Record<string, unknown>): Promise<void> {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(AlertDialog, { target, props }) as never);
  flushSync();
  await tick();
}
const panel = (): HTMLElement => document.body.querySelector("[role='alertdialog']") as HTMLElement;
const part = (name: string): HTMLElement => panel().querySelector(`[data-part='${name}']`) as HTMLElement;
const click = async (element: Element): Promise<void> => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
  await tick();
};
const escape = async (): Promise<void> => {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  flushSync();
  await tick();
};

describe("svelte alert dialog", () => {
  it("renders an alertdialog named by its title with the two answers", async () => {
    await mountAlert({ defaultOpen: true, confirmLabel: "Delete", cancelLabel: "Keep" });
    expect(panel().getAttribute("data-slot")).toBe("alert-dialog-content");
    expect(panel().getAttribute("data-dismissible")).toBeNull();
    expect(panel().querySelector("[data-part='title']")?.textContent).toBe("Alert");
    expect(part("cancel").textContent).toBe("Keep");
    expect(part("confirm").textContent).toBe("Delete");
  });

  it("confirms, then closes with the confirm-press reason", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    await mountAlert({ defaultOpen: true, onConfirm, onCancel, onOpenChange });
    await click(part("confirm"));
    await settleExit();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "confirm-press" }));
    expect(panel().hasAttribute("hidden")).toBe(true);
  });

  it("cancels, then closes with close-press", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    await mountAlert({ defaultOpen: true, onConfirm, onCancel, onOpenChange });
    await click(part("cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "close-press" }));
  });

  it("puts focus on the first control, which is Cancel", async () => {
    await mountAlert({ defaultOpen: true });
    expect(document.activeElement).toBe(part("cancel"));
  });

  it("defers Escape by default and treats it as cancellation when dismissible", async () => {
    const onCancel = vi.fn();
    await mountAlert({ defaultOpen: true, onCancel });
    await escape();
    expect(panel().hasAttribute("hidden")).toBe(false);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("closes on Escape when dismissible and reports cancellation", async () => {
    const onCancel = vi.fn();
    await mountAlert({ defaultOpen: true, dismissible: true, onCancel });
    await escape();
    await settleExit();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(panel().hasAttribute("hidden")).toBe(true);
  });
});
