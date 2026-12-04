// The overlay controllers and the toaster on the strict elements: a controller
// opens the element with a payload it reports, a detached trigger toggles it,
// open() resolves with the value a close companion carries, and a toaster
// feeds `<bevelo-toast>`.

import { createOverlayController, createToaster, flush } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { bindOverlayTrigger } from "../src/index";
import "../src/elements/dialog";
import "../src/elements/drawer";
import "../src/elements/popover";
import "../src/elements/tooltip";
import "../src/elements/hover-card";
import "../src/elements/toast";

afterEach(() => {
  document.body.innerHTML = "";
});

const settle = async (): Promise<void> => {
  for (let i = 0; i < 3; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
  flush();
};

function button(id: string): HTMLButtonElement {
  const node = document.createElement("button");
  node.id = id;
  document.body.append(node);
  return node;
}

describe("overlay controllers", () => {
  it("capability(dialog.controller) opens from a detached trigger with its payload and resolves with a close value", async () => {
    const controller = createOverlayController<string, string>();
    const dialog = document.createElement("bevelo-dialog");
    dialog.setAttribute("label", "Edit");
    const save = document.createElement("bevelo-dialog-close");
    save.setAttribute("value", "saved");
    save.textContent = "Save";
    dialog.append(save);
    document.body.append(dialog);
    dialog.controller = controller;
    const payloads: unknown[] = [];
    dialog.addEventListener("bevelo-payload-change", (event) => payloads.push((event as CustomEvent).detail));
    const trigger = button("edit");
    bindOverlayTrigger(trigger, { controller: controller as never, payload: "Ada" });

    trigger.click();
    await settle();
    expect(dialog.api.isOpen()).toBe(true);
    expect(dialog.payload).toBe("Ada");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    controller.close();
    await settle();

    const result = controller.open({ payload: "Grace" });
    await settle();
    expect(payloads).toEqual(["Ada", "Grace"]);
    document.querySelector<HTMLElement>("bevelo-dialog-close")!.click();
    await expect(result).resolves.toEqual({ reason: "close-press", returnValue: "saved" });
  });

  it("capability(drawer.controller) opens imperatively and resolves with the value its close carries", async () => {
    const controller = createOverlayController<undefined, string>();
    const drawer = document.createElement("bevelo-drawer");
    const share = document.createElement("bevelo-drawer-close");
    share.setAttribute("value", "share");
    drawer.append(share);
    drawer.controller = controller;
    document.body.append(drawer);
    const result = controller.open();
    await settle();
    expect(drawer.api.isOpen()).toBe(true);
    document.querySelector<HTMLElement>("bevelo-drawer-close")!.click();
    await expect(result).resolves.toEqual({ reason: "close-press", returnValue: "share" });
  });

  it("capability(popover.controller) follows the trigger that opened it and reports its payload", async () => {
    const controller = createOverlayController<string>();
    const popover = document.createElement("bevelo-popover");
    popover.setAttribute("label", "Details");
    document.body.append(popover);
    popover.controller = controller;
    const changes: unknown[] = [];
    popover.addEventListener("bevelo-payload-change", (event) => changes.push((event as CustomEvent).detail));
    const a = button("a");
    const b = button("b");
    bindOverlayTrigger(a, { controller: controller as never, payload: "alpha" });
    bindOverlayTrigger(b, { controller: controller as never, payload: "beta" });
    a.click();
    await settle();
    expect(popover.api.isOpen()).toBe(true);
    expect((popover.anchor as () => Element)()).toBe(a);
    b.click();
    await settle();
    expect(popover.api.isOpen()).toBe(true);
    expect((popover.anchor as () => Element)()).toBe(b);
    expect(a.getAttribute("aria-expanded")).toBe("false");
    expect(b.getAttribute("aria-expanded")).toBe("true");
    expect(changes).toEqual(["alpha", "beta"]);
  });

  it("capability(popover.container) portals the panel into the given container", async () => {
    const container = document.createElement("section");
    document.body.append(container);
    const popover = document.createElement("bevelo-popover");
    popover.container = container;
    popover.setAttribute("open", "");
    document.body.append(popover);
    await settle();
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it("capability(tooltip.controller) shares one bubble between triggers and follows the focused one", async () => {
    const controller = createOverlayController<string>();
    const tooltip = document.createElement("bevelo-tooltip");
    tooltip.setAttribute("delay-duration", "0");
    tooltip.setAttribute("close-delay", "0");
    tooltip.canHover = () => true;
    document.body.append(tooltip);
    tooltip.controller = controller;
    const copy = button("copy");
    bindOverlayTrigger(copy, { controller: controller as never, payload: "Copy link", mode: "hover" });
    copy.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    await settle();
    expect(tooltip.api.isOpen()).toBe(true);
    expect(tooltip.payload).toBe("Copy link");
    copy.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    await settle();
    expect(controller._getState().open).toBe(false);
  });

  it("capability(tooltip.content) renders slotted rich content in the bubble", async () => {
    const tooltip = document.createElement("bevelo-tooltip");
    tooltip.innerHTML = `<strong id="rich">Bold tip</strong>`;
    tooltip.setAttribute("open", "");
    document.body.append(tooltip);
    await settle();
    expect(document.getElementById("rich")?.closest("[role='tooltip']")).not.toBeNull();
  });

  it("capability(hover-card.controller) exposes the card's api on the element", async () => {
    const card = document.createElement("bevelo-hover-card");
    card.setAttribute("open-delay", "0");
    card.canHover = () => true;
    document.body.append(card);
    const changes: unknown[] = [];
    card.addEventListener("bevelo-open-change", (event) => changes.push((event as CustomEvent).detail));
    card.api.show();
    await settle();
    card.api.close();
    expect(changes).toEqual([
      [true, { reason: "imperative" }],
      [false, { reason: "escape-key" }],
    ]);
  });

  it("capability(hover-card.container) portals the card into the given container", async () => {
    const container = document.createElement("section");
    document.body.append(container);
    const card = document.createElement("bevelo-hover-card");
    card.container = () => container;
    card.innerHTML = `<p id="card">Card</p>`;
    card.setAttribute("open", "");
    document.body.append(card);
    await settle();
    expect(container.querySelector("[data-slot='hover-card-content']")).not.toBeNull();
  });
});

describe("toaster", () => {
  it("capability(toast.toaster) renders what the toaster holds and removes a closed message from it", async () => {
    const toaster = createToaster();
    const toast = document.createElement("bevelo-toast");
    toast.toaster = toaster;
    document.body.append(toast);
    toaster.success("Saved");
    await settle();
    expect(document.body.textContent).toContain("Saved");
    document.querySelector<HTMLElement>("[data-part='close']")!.click();
    await settle();
    expect(toaster.messages()).toEqual([]);
  });

  it("capability(toast.item-parts) renders each message through renderItem and marks a running async action pending", async () => {
    const toaster = createToaster();
    const toast = document.createElement("bevelo-toast");
    let finish = (): void => {};
    toast.toaster = toaster;
    toast.renderItem = (item, controls) => {
      const node = document.createElement("div");
      node.className = "custom";
      node.dataset["file"] = String((item.data as { file: string }).file);
      const retry = document.createElement("button");
      retry.textContent = item.action?.label ?? "";
      retry.onclick = () => void controls.action();
      node.append(item.title, retry);
      return node;
    };
    document.body.append(toast);
    toaster({
      title: "Upload",
      data: { file: "a.png" },
      action: { label: "Retry", onAction: () => new Promise<void>((done) => (finish = done)) },
    });
    await settle();
    const custom = document.querySelector<HTMLElement>(".custom")!;
    expect(custom.dataset["file"]).toBe("a.png");
    custom.querySelector("button")!.click();
    await settle();
    expect(custom.hasAttribute("data-pending")).toBe(true);
    finish();
    await settle();
    expect(toaster.items()).toEqual([]);
  });

  it("capability(toast.controller) exposes the region's api on the element", async () => {
    const onDismiss = vi.fn();
    const toast = document.createElement("bevelo-toast");
    toast.messages = [{ id: "a", title: "Hi" }];
    toast.addEventListener("bevelo-dismiss", (event) => onDismiss((event as CustomEvent).detail));
    document.body.append(toast);
    await settle();
    toast.api.dismiss("a");
    expect(onDismiss).toHaveBeenCalledWith("a");
  });
});
