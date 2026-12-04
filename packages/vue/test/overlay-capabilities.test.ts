// The overlay controllers in Vue: a controller opens the overlay with a
// payload the content slot renders, a detached trigger toggles it, and the
// open() promise resolves with the value the content closed with.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, withDirectives } from "vue";
import { Dialog, createDialogController } from "../src/dialog";
import { Drawer, createDrawerController } from "../src/drawer";
import { Popover, createPopoverController } from "../src/popover";
import { Tooltip, createTooltipController } from "../src/tooltip";
import { HoverCard, createHoverCardController } from "../src/hover-card";
import { vOverlayTrigger } from "../src/overlay-controller";
import type { OverlaySlotProps } from "../src/overlay-controller";

const settle = async (): Promise<void> => {
  for (let i = 0; i < 3; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("overlay controllers", () => {
  it("capability(dialog.controller) opens with a payload, binds a detached trigger and resolves with the close value", async () => {
    const controller = createDialogController<{ name: string }, string>();
    const onOpenChange = vi.fn();
    const wrapper = mount(
      defineComponent({
        render: () => [
          withDirectives(h("button", { id: "trigger" }, "Edit"), [
            [vOverlayTrigger, { controller, payload: { name: "Ada" } }],
          ]),
          h(Dialog, { controller, label: "Edit", onOpenChange }, {
            default: (scope: OverlaySlotProps<{ name: string }, string>) => [
              h("p", { id: "who" }, scope.payload?.name ?? "nobody"),
              h("button", { id: "save", onClick: () => scope.close("saved") }, "Save"),
            ],
          }),
        ],
      }),
      { attachTo: document.body },
    );
    await settle();
    const trigger = document.getElementById("trigger") as HTMLButtonElement;
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    trigger.click();
    await settle();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(document.getElementById("who")?.textContent).toBe("Ada");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(onOpenChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: "imperative" }));

    controller.close();
    await settle();
    const result = controller.open({ payload: { name: "Grace" } });
    await settle();
    expect(document.getElementById("who")?.textContent).toBe("Grace");
    (document.getElementById("save") as HTMLButtonElement).click();
    await expect(result).resolves.toEqual({ reason: "close-press", returnValue: "saved" });
    await settle();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    wrapper.unmount();
  });

  it("capability(dialog.controller) resolves a pending open with the primitive's reason on Escape", async () => {
    const controller = createDialogController();
    const wrapper = mount(() => h(Dialog, { controller, label: "Info" }, { default: () => h("p", "Body") }), {
      attachTo: document.body,
    });
    const result = controller.open();
    await settle();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await expect(result).resolves.toEqual({ reason: "escape-key" });
    wrapper.unmount();
  });

  it("capability(drawer.controller) opens imperatively and resolves with the value its content closed with", async () => {
    const controller = createDrawerController<undefined, string>();
    const wrapper = mount(
      () =>
        h(Drawer, { controller, label: "Photo" }, {
          default: (scope: OverlaySlotProps<undefined, string>) =>
            h("button", { id: "share", onClick: () => scope.close("share") }, "Share"),
        }),
      { attachTo: document.body },
    );
    const result = controller.open();
    await settle();
    expect(document.querySelector('[data-slot="drawer-content"], [role="dialog"]')).not.toBeNull();
    (document.getElementById("share") as HTMLButtonElement).click();
    await expect(result).resolves.toEqual({ reason: "close-press", returnValue: "share" });
    wrapper.unmount();
  });

  it("capability(popover.controller) follows the trigger that opened it and reports its payload", async () => {
    const controller = createPopoverController<string>();
    const onPayloadChange = vi.fn();
    const wrapper = mount(
      defineComponent({
        render: () => [
          withDirectives(h("button", { id: "a" }, "A"), [[vOverlayTrigger, { controller, payload: "alpha" }]]),
          withDirectives(h("button", { id: "b" }, "B"), [[vOverlayTrigger, { controller, payload: "beta" }]]),
          h(Popover, { controller, label: "Details", onPayloadChange }, {
            default: (scope: OverlaySlotProps<string>) => h("p", { id: "payload" }, scope.payload ?? ""),
          }),
        ],
      }),
      { attachTo: document.body },
    );
    await settle();
    const a = document.getElementById("a") as HTMLButtonElement;
    const b = document.getElementById("b") as HTMLButtonElement;
    a.click();
    await settle();
    expect(document.getElementById("payload")?.textContent).toBe("alpha");
    expect(a.getAttribute("aria-expanded")).toBe("true");
    b.click();
    await settle();
    expect(document.getElementById("payload")?.textContent).toBe("beta");
    expect(a.getAttribute("aria-expanded")).toBe("false");
    expect(b.getAttribute("aria-expanded")).toBe("true");
    expect(onPayloadChange.mock.calls.map((call) => call[0])).toEqual(["alpha", "beta"]);
    b.click();
    await settle();
    expect(b.getAttribute("aria-expanded")).toBe("false");
    wrapper.unmount();
  });

  it("capability(popover.container) portals the panel into the given container", async () => {
    const container = document.createElement("section");
    document.body.append(container);
    const wrapper = mount(() => h(Popover, { open: true, label: "In container", container }, () => h("p", "Hi")), {
      attachTo: document.body,
    });
    await settle();
    expect(container.querySelector('[data-part="root"], [role="dialog"]')).not.toBeNull();
    wrapper.unmount();
  });

  it("capability(tooltip.controller) shares one bubble between triggers and renders the hovered one's payload", async () => {
    const controller = createTooltipController<string>();
    const wrapper = mount(
      defineComponent({
        render: () => [
          withDirectives(h("button", { id: "copy" }, "Copy"), [
            [vOverlayTrigger, { controller, payload: "Copy link", mode: "hover" }],
          ]),
          h(Tooltip, { controller, delayDuration: 0, closeDelay: 0, canHover: () => true }, {
            default: (scope: OverlaySlotProps<string>) => h("span", { id: "tip" }, scope.payload ?? ""),
          }),
        ],
      }),
      { attachTo: document.body },
    );
    await settle();
    const copy = document.getElementById("copy") as HTMLButtonElement;
    copy.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    await settle();
    expect(document.getElementById("tip")?.textContent).toBe("Copy link");
    expect(controller._getState()).toMatchObject({ open: true, anchor: copy });
    copy.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    await settle();
    expect(controller._getState().open).toBe(false);
    wrapper.unmount();
  });

  it("capability(tooltip.content) renders rich bubble content from the default slot", async () => {
    const wrapper = mount(
      () => h(Tooltip, { open: true }, () => h("strong", { id: "rich" }, "Bold tip")),
      { attachTo: document.body },
    );
    await settle();
    expect(document.getElementById("rich")?.textContent).toBe("Bold tip");
    wrapper.unmount();
  });

  it("capability(hover-card.controller) hands the host the card's api", async () => {
    const controller = createHoverCardController();
    const onOpenChange = vi.fn();
    const wrapper = mount(
      () => h(HoverCard, { controller, openDelay: 0, canHover: () => true, onOpenChange }, () => h("p", "Card")),
      { attachTo: document.body },
    );
    await settle();
    controller.api?.show();
    await settle();
    expect(onOpenChange).toHaveBeenLastCalledWith(true, { reason: "imperative" });
    controller.api?.close();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, { reason: "escape-key" });
    wrapper.unmount();
    expect(controller.api).toBeUndefined();
  });

  it("capability(hover-card.container) portals the card into the given container", async () => {
    const container = document.createElement("section");
    document.body.append(container);
    const wrapper = mount(() => h(HoverCard, { open: true, container }, () => h("p", { id: "card" }, "Card")), {
      attachTo: document.body,
    });
    await settle();
    expect(container.querySelector("#card")).not.toBeNull();
    wrapper.unmount();
  });
});
