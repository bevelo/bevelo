// The framework-free halves the adapters share: the overlay controller with its
// connection and detached trigger, and the toaster store.

import { describe, expect, it, vi } from "vite-plus/test";
import { bindOverlayTrigger, connectOverlay, createOverlayController } from "../src/bindings/overlay-controller";
import { createToaster } from "../src/primitives/toast-logic";

function fakeOverlay() {
  let open = false;
  const payloads: unknown[] = [];
  const controller = createOverlayController<string, number>();
  const connection = connectOverlay(controller, {
    isOpen: () => open,
    request: (next, reason) => {
      open = next;
      connection.report(next, `${reason}-seen`);
    },
    payloadChanged: (payload) => payloads.push(payload),
  });
  connection.attach();
  return { controller, connection, payloads, isOpen: () => open, setOpen: (next: boolean) => (open = next) };
}

describe("overlay controller", () => {
  it("an open queued before the overlay connects runs on connect", async () => {
    const controller = createOverlayController<string>();
    const result = controller.open({ payload: "early" });
    let open = false;
    const payloads: unknown[] = [];
    const connection = connectOverlay(controller, {
      isOpen: () => open,
      request: (next) => {
        open = next;
        connection.report(next);
      },
      payloadChanged: (payload) => payloads.push(payload),
    });
    expect(open).toBe(false);
    connection.attach();
    expect(open).toBe(true);
    expect(connection.payload()).toBe("early");
    expect(payloads).toEqual([]);
    controller.close();
    await expect(result).resolves.toEqual({ reason: "imperative" });
  });

  it("close resolves the pending open with the value and the caller's reason", async () => {
    const { controller } = fakeOverlay();
    const result = controller.open({ payload: "a" });
    controller.close(7, "close-press");
    await expect(result).resolves.toEqual({ reason: "close-press", returnValue: 7 });
  });

  it("a close the overlay makes itself resolves with the overlay's reason", async () => {
    const { controller, connection, setOpen } = fakeOverlay();
    const result = controller.open();
    setOpen(false);
    connection.report(false, "escape-key");
    await expect(result).resolves.toEqual({ reason: "escape-key" });
  });

  it("a second open resolves the first with replaced", async () => {
    const { controller } = fakeOverlay();
    const first = controller.open({ payload: "one" });
    void controller.open({ payload: "two" });
    await expect(first).resolves.toEqual({ reason: "replaced" });
  });

  it("keeps a point anchor when a later open only replaces the payload", () => {
    const { controller, connection } = fakeOverlay();
    const point = { x: 10, y: 20 };
    void controller.open({ anchor: point, payload: "one" });
    void controller.open({ payload: "two" });
    expect(connection.anchor()).toBe(point);
    expect(controller._getState().anchor).toBe(point);
  });

  it("toggle with a new anchor while open moves the overlay and keeps it open", () => {
    const { controller, isOpen, payloads } = fakeOverlay();
    const a = document.createElement("button");
    const b = document.createElement("button");
    controller.toggle({ anchor: a, payload: "a" });
    controller.toggle({ anchor: b, payload: "b" });
    expect(isOpen()).toBe(true);
    expect(controller._getState()).toMatchObject({ open: true, anchor: b, payload: "b" });
    expect(payloads).toEqual(["a", "b"]);
    controller.toggle({ anchor: b });
    expect(isOpen()).toBe(false);
  });

  it("a trigger toggles on click and mirrors its own open state", () => {
    const { controller } = fakeOverlay();
    const a = document.createElement("button");
    const b = document.createElement("button");
    const bindingA = bindOverlayTrigger(a, { controller, payload: "a" });
    bindOverlayTrigger(b, { controller, payload: "b" });
    expect(a.getAttribute("aria-haspopup")).toBe("dialog");
    a.click();
    expect(a.getAttribute("aria-expanded")).toBe("true");
    expect(b.getAttribute("aria-expanded")).toBe("false");
    b.click();
    expect(a.getAttribute("aria-expanded")).toBe("false");
    expect(b.getAttribute("data-state")).toBe("open");
    bindingA.destroy();
    expect(a.hasAttribute("aria-expanded")).toBe(false);
  });

  it("a hover trigger opens on focus and closes on blur", () => {
    const { controller, isOpen } = fakeOverlay();
    const a = document.createElement("button");
    bindOverlayTrigger(a, { controller, payload: "tip", mode: "hover" });
    a.dispatchEvent(new FocusEvent("focusin"));
    expect(isOpen()).toBe(true);
    expect(a.hasAttribute("aria-expanded")).toBe(false);
    a.dispatchEvent(new FocusEvent("focusout"));
    expect(isOpen()).toBe(false);
  });
});

describe("createToaster", () => {
  it("keeps the newest max messages and reports each removal once with its reason", () => {
    const onDismiss = vi.fn();
    const toaster = createToaster({ max: 2 });
    toaster("one", { onDismiss });
    toaster.success("two");
    toaster.error("three");
    expect(toaster.messages().map((message) => message.title)).toEqual(["two", "three"]);
    expect(toaster.messages()[1]).toMatchObject({ status: "error" });
    toaster.dismiss(toaster.items()[0]!.id, "close-press");
    expect(toaster.items().map((item) => item.title)).toEqual(["three"]);
    toaster.clear();
    expect(toaster.items()).toEqual([]);
  });

  it("a loading message has no duration and settles through promise", async () => {
    const toaster = createToaster({ duration: 3000 });
    const task = toaster.promise(Promise.resolve(2), { loading: "Saving", success: (n) => `Saved ${n}`, error: "Failed" });
    expect(toaster.messages()[0]).toEqual({ id: "toast-1", title: "Saving", status: "info" });
    await task;
    expect(toaster.items()[0]).toMatchObject({ title: "Saved 2", status: "success" });
    expect(toaster.messages()[0]).toMatchObject({ duration: 3000, status: "success" });
  });

  it("keeps data and action callbacks on items and runs the action by id", () => {
    const onAction = vi.fn();
    const toaster = createToaster();
    const id = toaster({ title: "Archived", data: { thread: 4 }, action: { label: "Undo", onAction } });
    expect(toaster.items()[0]).toMatchObject({ data: { thread: 4 }, index: 0 });
    toaster.action(id);
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(toaster.update("missing", { title: "x" })).toBe(false);
  });
});
