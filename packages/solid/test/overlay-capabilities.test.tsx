// The overlay controllers and the toaster in Solid: a controller opens the
// overlay with a payload the children function renders, a detached trigger
// toggles it, open() resolves with the value the content closed with, and a
// toaster renders through a region whose parts read the message they sit in.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Dialog, createDialogController } from "../src/dialog";
import { Drawer, createDrawerController } from "../src/drawer";
import { Popover, createPopoverController } from "../src/popover";
import { Tooltip, createTooltipController } from "../src/tooltip";
import { HoverCard, createHoverCardController } from "../src/hover-card";
import {
  Toast,
  ToastAction,
  ToastRegion,
  ToastTitle,
  createToastController,
  createToaster,
} from "../src/toast";
import { overlayTrigger } from "../src/overlay-controller";
import type { OverlayScope } from "../src/overlay-controller";

const disposers: (() => void)[] = [];

afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  document.body.innerHTML = "";
});

function mount(node: () => JSX.Element): void {
  const host = document.createElement("div");
  document.body.append(host);
  disposers.push(render(node, host));
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 3; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

const text = (selector: string): string | null | undefined => document.querySelector(selector)?.textContent;

function payloadContent(value?: unknown) {
  return (scope: OverlayScope) => (
    <div>
      <p class="who">{String(scope.payload ?? "")}</p>
      <button class="done" onClick={() => scope.close(value)}>
        Done
      </button>
    </div>
  );
}

describe("overlay controllers", () => {
  it("capability(dialog.controller) opens from a detached trigger with its payload and resolves with the close value", async () => {
    const controller = createDialogController<string, string>();
    const onOpenChange = vi.fn();
    mount(() => (
      <>
        <button id="edit" ref={(el) => overlayTrigger(el, () => ({ controller, payload: "Ada" }))}>
          Edit
        </button>
        <Dialog controller={controller} label="Edit" onOpenChange={onOpenChange}>
          {payloadContent("saved")}
        </Dialog>
      </>
    ));
    await settle();
    const trigger = document.getElementById("edit") as HTMLButtonElement;
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
    trigger.click();
    await settle();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(text(".who")).toBe("Ada");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    controller.close();
    await settle();
    const result = controller.open({ payload: "Grace" });
    await settle();
    expect(text(".who")).toBe("Grace");
    document.querySelector<HTMLElement>(".done")!.click();
    await expect(result).resolves.toEqual({ reason: "close-press", returnValue: "saved" });
  });

  it("capability(drawer.controller) opens imperatively and resolves with the value its content closed with", async () => {
    const controller = createDrawerController<undefined, string>();
    mount(() => (
      <Drawer controller={controller} label="Photo">
        {payloadContent("share")}
      </Drawer>
    ));
    const result = controller.open();
    await settle();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    document.querySelector<HTMLElement>(".done")!.click();
    await expect(result).resolves.toEqual({ reason: "close-press", returnValue: "share" });
  });

  it("capability(popover.controller) follows the trigger that opened it and reports its payload", async () => {
    const controller = createPopoverController<string>();
    const onPayloadChange = vi.fn();
    mount(() => (
      <>
        <button id="a" ref={(el) => overlayTrigger(el, () => ({ controller, payload: "alpha" }))}>
          A
        </button>
        <button id="b" ref={(el) => overlayTrigger(el, () => ({ controller, payload: "beta" }))}>
          B
        </button>
        <Popover controller={controller} label="Details" onPayloadChange={onPayloadChange}>
          {payloadContent()}
        </Popover>
      </>
    ));
    await settle();
    const a = document.getElementById("a") as HTMLButtonElement;
    const b = document.getElementById("b") as HTMLButtonElement;
    a.click();
    await settle();
    expect(text(".who")).toBe("alpha");
    expect(a.getAttribute("aria-expanded")).toBe("true");
    b.click();
    await settle();
    expect(text(".who")).toBe("beta");
    expect(a.getAttribute("aria-expanded")).toBe("false");
    expect(b.getAttribute("aria-expanded")).toBe("true");
    expect(onPayloadChange.mock.calls.map((call) => call[0])).toEqual(["alpha", "beta"]);
  });

  it("capability(popover.container) portals the panel into the given container", async () => {
    const container = document.createElement("section");
    document.body.append(container);
    mount(() => <Popover open label="In container" container={container} />);
    await settle();
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it("capability(tooltip.controller) shares one bubble between triggers and renders the hovered one's payload", async () => {
    const controller = createTooltipController<string>();
    mount(() => (
      <>
        <button id="copy" ref={(el) => overlayTrigger(el, () => ({ controller, payload: "Copy link", mode: "hover" }))}>
          Copy
        </button>
        <Tooltip controller={controller} delayDuration={0} closeDelay={0} canHover={() => true}>
          {payloadContent()}
        </Tooltip>
      </>
    ));
    await settle();
    const copy = document.getElementById("copy") as HTMLButtonElement;
    copy.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    await settle();
    expect(text(".who")).toBe("Copy link");
    expect(controller._getState()).toMatchObject({ open: true, anchor: copy });
    copy.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    await settle();
    expect(controller._getState().open).toBe(false);
  });

  it("capability(tooltip.content) renders rich bubble content from children", async () => {
    mount(() => (
      <Tooltip open>
        <strong id="rich">Bold tip</strong>
      </Tooltip>
    ));
    await settle();
    expect(text("#rich")).toBe("Bold tip");
  });

  it("capability(hover-card.controller) hands the host the card's api", async () => {
    const controller = createHoverCardController();
    const onOpenChange = vi.fn();
    mount(() => (
      <HoverCard controller={controller} openDelay={0} canHover={() => true} onOpenChange={onOpenChange}>
        <p>Card</p>
      </HoverCard>
    ));
    await settle();
    controller.show();
    await settle();
    expect(onOpenChange).toHaveBeenLastCalledWith(true, { reason: "imperative" });
    controller.close();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, { reason: "escape-key" });
  });

  it("capability(hover-card.container) portals the card into the given container", async () => {
    const container = document.createElement("section");
    document.body.append(container);
    mount(() => (
      <HoverCard open container={container}>
        <p id="card">Card</p>
      </HoverCard>
    ));
    await settle();
    expect(container.querySelector("#card")).not.toBeNull();
  });
});

describe("toaster", () => {
  it("capability(toast.toaster) renders what the toaster holds and removes a closed message from it", async () => {
    const toaster = createToaster();
    const onDismiss = vi.fn();
    mount(() => <ToastRegion toaster={toaster} onDismiss={onDismiss} />);
    toaster.success("Saved");
    await settle();
    expect(document.body.textContent).toContain("Saved");
    document.querySelector<HTMLElement>("[data-part='close']")!.click();
    await settle();
    expect(toaster.messages()).toEqual([]);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("capability(toast.item-parts) renders each message through a children function and holds data-pending while an async action runs", async () => {
    const toaster = createToaster();
    let finish = (): void => {};
    mount(() => (
      <ToastRegion toaster={toaster}>
        {(item) => (
          <div class="custom" data-file={String((item.data as { file?: string } | undefined)?.file)}>
            <ToastTitle />
            <ToastAction />
          </div>
        )}
      </ToastRegion>
    ));
    toaster({
      title: "Upload",
      data: { file: "a.png" },
      action: { label: "Retry", onAction: () => new Promise<void>((done) => (finish = done)) },
    });
    await settle();
    expect(text("[data-part='title']")).toBe("Upload");
    expect(document.querySelector(".custom")?.getAttribute("data-file")).toBe("a.png");
    const action = document.querySelector<HTMLElement>("[data-part='action']")!;
    action.click();
    await settle();
    expect(action.hasAttribute("data-pending")).toBe(true);
    finish();
    await settle();
    expect(toaster.items()).toEqual([]);
  });

  it("capability(toast.controller) hands the host the region's api", async () => {
    const controller = createToastController();
    const onDismiss = vi.fn();
    mount(() => <Toast messages={[{ id: "a", title: "Hi" }]} controller={controller} onDismiss={onDismiss} />);
    await settle();
    controller.dismiss("a");
    expect(onDismiss).toHaveBeenCalledWith("a");
  });
});
