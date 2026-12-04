// The overlay controllers in Svelte: a controller opens the overlay with a
// payload the children snippet renders, a detached trigger toggles it, and the
// open() promise resolves with the value the content closed with.
import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  Dialog,
  Drawer,
  HoverCard,
  Popover,
  Tooltip,
  createDialogController,
  createDrawerController,
  createPopoverController,
  createTooltipController,
  overlayTrigger,
} from "../src/index";
import PayloadHarness from "./overlay-payload-harness.svelte";

const apps: ReturnType<typeof mount>[] = [];

afterEach(() => {
  for (const app of apps.splice(0)) unmount(app);
  flushSync();
  document.body.innerHTML = "";
});

function render(component: unknown, props: Record<string, unknown>): ReturnType<typeof mount> {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(component as never, { target, props });
  apps.push(app);
  flushSync();
  return app;
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 3; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
  flushSync();
};

/** Mounts an overlay whose children snippet shows the payload and closes with `value`. */
function renderWithPayload(overlay: unknown, props: Record<string, unknown>, value?: unknown): void {
  render(PayloadHarness, { overlay, value, ...props });
}

function trigger(id: string): HTMLButtonElement {
  const node = document.createElement("button");
  node.id = id;
  document.body.append(node);
  return node;
}

describe("overlay controllers", () => {
  it("capability(dialog.controller) opens from a detached trigger with its payload and resolves with the close value", async () => {
    const controller = createDialogController<string, string>();
    const onOpenChange = vi.fn();
    const button = trigger("edit");
    const binding = overlayTrigger(button, { controller: controller as never, payload: "Ada" });
    renderWithPayload(Dialog, { controller, label: "Edit", onOpenChange }, "saved");
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");

    button.click();
    await settle();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(document.querySelector(".who")?.textContent).toBe("Ada");
    expect(button.getAttribute("aria-expanded")).toBe("true");

    controller.close();
    await settle();
    const result = controller.open({ payload: "Grace" });
    await settle();
    expect(document.querySelector(".who")?.textContent).toBe("Grace");
    document.querySelector<HTMLElement>(".done")!.click();
    await expect(result).resolves.toEqual({ reason: "close-press", returnValue: "saved" });
    binding.destroy();
  });

  it("capability(drawer.controller) opens imperatively and resolves with the value its content closed with", async () => {
    const controller = createDrawerController<undefined, string>();
    renderWithPayload(Drawer, { controller, label: "Photo" }, "share");
    const result = controller.open();
    await settle();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    document.querySelector<HTMLElement>(".done")!.click();
    await expect(result).resolves.toEqual({ reason: "close-press", returnValue: "share" });
  });

  it("capability(popover.controller) follows the trigger that opened it and reports its payload", async () => {
    const controller = createPopoverController<string>();
    const onPayloadChange = vi.fn();
    const a = trigger("a");
    const b = trigger("b");
    overlayTrigger(a, { controller: controller as never, payload: "alpha" });
    overlayTrigger(b, { controller: controller as never, payload: "beta" });
    renderWithPayload(Popover, { controller, label: "Details", onPayloadChange });
    a.click();
    await settle();
    expect(document.querySelector(".who")?.textContent).toBe("alpha");
    expect(a.getAttribute("aria-expanded")).toBe("true");
    b.click();
    await settle();
    expect(document.querySelector(".who")?.textContent).toBe("beta");
    expect(a.getAttribute("aria-expanded")).toBe("false");
    expect(b.getAttribute("aria-expanded")).toBe("true");
    expect(onPayloadChange.mock.calls.map((call) => call[0])).toEqual(["alpha", "beta"]);
  });

  it("capability(popover.container) portals the panel into the given container", async () => {
    const container = document.createElement("section");
    document.body.append(container);
    render(Popover, { open: true, label: "In container", container });
    await settle();
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it("capability(tooltip.controller) shares one bubble between triggers and renders the hovered one's payload", async () => {
    const controller = createTooltipController<string>();
    const copy = trigger("copy");
    overlayTrigger(copy, { controller: controller as never, payload: "Copy link", mode: "hover" });
    renderWithPayload(Tooltip, { controller, delayDuration: 0, closeDelay: 0, canHover: () => true });
    copy.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    await settle();
    expect(document.querySelector(".who")?.textContent).toBe("Copy link");
    expect(controller._getState()).toMatchObject({ open: true, anchor: copy });
    copy.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    await settle();
    expect(controller._getState().open).toBe(false);
  });

  it("capability(tooltip.content) renders rich bubble content from the children snippet", async () => {
    const rich = createRawSnippet(() => ({ render: () => `<strong id="rich">Bold tip</strong>` }));
    render(Tooltip, { open: true, children: rich });
    await settle();
    expect(document.getElementById("rich")?.textContent).toBe("Bold tip");
  });

  it("capability(hover-card.controller) exposes the card's api on the instance", async () => {
    const onOpenChange = vi.fn();
    const app = render(HoverCard, { openDelay: 0, canHover: () => true, onOpenChange }) as {
      api(): { show(): void; close(): void };
    };
    app.api().show();
    await settle();
    expect(onOpenChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    app.api().close();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: expect.any(String) }));
  });

  it("capability(hover-card.container) portals the card into the given container", async () => {
    const container = document.createElement("section");
    document.body.append(container);
    const card = createRawSnippet(() => ({ render: () => `<p id="card">Card</p>` }));
    render(HoverCard, { open: true, container, children: card });
    await settle();
    expect(container.querySelector("#card")).not.toBeNull();
  });
});
