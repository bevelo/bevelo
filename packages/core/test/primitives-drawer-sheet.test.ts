// The drawer and sheet primitives: the contract a wrapper relies on.
//
// The React and Solid suites drive the same behaviour through a DOM. What is
// left to prove here is the kernel's own half, which no adapter can see: the
// attributes and ids the panel/title/description pair carries, the reason a
// request reports, the controlled rule (the host's value is never written), the
// phase-driven exit attributes, and the sheet's detent resolution and extent.

import { describe, expect, it, vi } from "vite-plus/test";
import { drawerPrimitive } from "../src/primitives/drawer";
import { sheetPrimitive } from "../src/primitives/sheet";

describe("drawerPrimitive", () => {
  it("writes the family's panel, its ids and its name", () => {
    const drawer = drawerPrimitive({
      open: true,
      label: "Filters",
      description: "Narrow the list.",
      idSeed: "seed",
    });
    const root = drawer.part("root");
    expect(root).toBeDefined();
    expect(root?.attrs).toMatchObject({
      role: "dialog",
      id: "seed-dialog",
      "data-slot": "drawer-content",
      "data-state": "open",
      "data-role": "dialog",
      "data-side": "bottom",
      "data-size": 0,
      "aria-labelledby": "seed-dialog-title",
      "aria-describedby": "seed-dialog-description",
      "aria-modal": "true",
      tabindex: -1,
    });
    // Open and idle: not hidden, no exit markers.
    expect(root?.attrs["hidden"]).toBeUndefined();
    expect(root?.attrs["data-ending-style"]).toBeUndefined();
    expect(drawer.part("title")?.attrs).toMatchObject({
      id: "seed-dialog-title",
      "data-part": "title",
      "data-slot": "drawer-title",
    });
    expect(drawer.part("description")?.attrs).toMatchObject({
      id: "seed-dialog-description",
      "data-part": "description",
    });
    // Modal is the default, so the backdrop exists.
    expect(drawer.part("backdrop")?.attrs).toMatchObject({
      "data-dialog-backdrop": "",
      "data-slot": "drawer-backdrop",
      "aria-hidden": "true",
    });
  });

  it("derives the panel id from the host's id when given", () => {
    const drawer = drawerPrimitive({ open: true, id: "drawer-7" });
    expect(drawer.part("root")?.attrs["id"]).toBe("drawer-7");
    expect(drawer.part("title")?.attrs["id"]).toBe("drawer-7-title");
  });

  it("reports a dismissal once, with its reason, and moves an uncontrolled value", () => {
    const onOpenChange = vi.fn();
    const drawer = drawerPrimitive({ defaultOpen: true, onOpenChange });
    expect(drawer.get().open).toBe(true);
    expect(drawer.api.dismiss("escape-key")).toBe(true);
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false, "escape-key");
    expect(drawer.get().open).toBe(false);
  });

  it("does not report a request that changes nothing in an uncontrolled panel", () => {
    const onOpenChange = vi.fn();
    const drawer = drawerPrimitive({ defaultOpen: true, onOpenChange });
    drawer.api.open();
    expect(onOpenChange).not.toHaveBeenCalled();
    drawer.api.close();
    drawer.api.close();
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false, "imperative");
  });

  it("never writes a controlled value, but still reports the request", () => {
    const onOpenChange = vi.fn();
    const drawer = drawerPrimitive({ open: true, onOpenChange });
    drawer.api.dismiss("outside-press");
    expect(onOpenChange).toHaveBeenCalledWith(false, "outside-press");
    expect(drawer.get().open).toBe(true);
    // A host that then sends the value moves it, like any controlled option.
    drawer.update({ open: false });
    expect(drawer.get().open).toBe(false);
  });

  it("defers every dismissal when dismissible is false", () => {
    const onOpenChange = vi.fn();
    const drawer = drawerPrimitive({ defaultOpen: true, dismissible: false, onOpenChange });
    expect(drawer.api.dismiss("escape-key")).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(drawer.get().open).toBe(true);
    expect(drawer.part("root")?.attrs["data-dismissible"]).toBeUndefined();
  });

  it("renders the grabber only while swiping is allowed", () => {
    expect(drawerPrimitive({ open: true }).part("handle")?.attrs).toMatchObject({
      type: "button",
      "data-part": "handle",
      "data-slot": "drawer-handle",
      "aria-label": "Drag to close",
    });
    expect(drawerPrimitive({ open: true, swipeToDismiss: false }).part("handle")).toBeUndefined();
  });

  it("keeps the inline size and the follow transform in one style attribute", () => {
    const drawer = drawerPrimitive({ open: true, side: "bottom", size: 240 });
    expect(drawer.part("root")?.attrs["style"]).toBe("touch-action: pan-x; height: 240px");
    // The transform is rendered from state; there is no DOM write in the kernel.
    drawer.update({});
    expect(drawer.part("root")?.attrs["style"]).toBe("touch-action: pan-x; height: 240px");
  });

  it("renders the exit markers and keeps the panel while exiting", () => {
    const drawer = drawerPrimitive({ defaultOpen: true });
    drawer.api.setPhase("exiting");
    const exiting = drawer.part("root");
    expect(exiting?.attrs["data-ending-style"]).toBe("");
    expect(exiting?.attrs["inert"]).toBe("");
    expect(exiting?.attrs["hidden"]).toBeUndefined();
    drawer.api.setPhase("idle");
    drawer.api.dismiss("close-press");
    drawer.api.setPhase("idle");
    expect(drawer.part("root")?.attrs["hidden"]).toBe(true);
  });
});

describe("sheetPrimitive", () => {
  it("resolves its places and puts the sheet on the one it opens at", () => {
    const sheet = sheetPrimitive({ open: true, detents: [0.5, 1] });
    sheet.api.measure({ container: 800, content: 800 });
    const state = sheet.get();
    expect(state.detents.map((detent) => detent.id)).toEqual(["0.5", "1"]);
    expect(state.resting).toBe(0);
    expect(state.extent).toBe(400);
    const root = sheet.part("root");
    expect(root?.attrs["data-detent"]).toBe("0.5");
    expect(root?.attrs["data-side"]).toBe("bottom");
    expect(root?.attrs["style"]).toBe("height: 400px");
  });

  it("caps a content detent at the sheet's own size", () => {
    const sheet = sheetPrimitive({ open: true, detents: ["content"] });
    sheet.api.measure({ container: 800, content: 300 });
    expect(sheet.get().extent).toBe(300);
    expect(sheet.part("root")?.attrs["style"]).toBe("height: 300px");
  });

  it("takes the opening index from defaultDetent", () => {
    const sheet = sheetPrimitive({ open: true, detents: [0.5, 1], defaultDetent: 1 });
    sheet.api.measure({ container: 800, content: 800 });
    expect(sheet.get().resting).toBe(1);
    expect(sheet.get().extent).toBe(800);
    expect(sheet.part("root")?.attrs["data-detent"]).toBe("1");
  });

  it("writes a width for a side sheet", () => {
    const sheet = sheetPrimitive({ open: true, side: "right", detents: [0.5] });
    sheet.api.measure({ container: 1000, content: 1000 });
    expect(sheet.part("root")?.attrs["style"]).toBe("width: 500px");
  });

  it("reports every close through onDismiss, and only closes", () => {
    const onOpenChange = vi.fn();
    const onDismiss = vi.fn();
    const sheet = sheetPrimitive({ defaultOpen: true, onOpenChange, onDismiss });
    sheet.api.dismiss("drag");
    expect(onOpenChange).toHaveBeenCalledWith(false, "drag");
    expect(onDismiss).toHaveBeenCalledWith("drag");
    // An open request is not a dismissal.
    sheet.api.open();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("refuses a dismissal when dismissible is false", () => {
    const onDismiss = vi.fn();
    const sheet = sheetPrimitive({ defaultOpen: true, dismissible: false, onDismiss });
    expect(sheet.api.dismiss("drag")).toBe(false);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("shows the grabber while a drag can do something", () => {
    // One place and a way to close is still draggable.
    expect(sheetPrimitive({ open: true }).part("handle")).toBeDefined();
    // Two places is draggable with or without a way to close.
    expect(sheetPrimitive({ open: true, detents: [0.5, 1], dismissible: false }).part("handle")).toBeDefined();
    // One place and no way to close: nothing for a drag to do.
    expect(sheetPrimitive({ open: true, detents: [0.5], dismissible: false }).part("handle")).toBeUndefined();
  });

  it("drops the measured size when the exit settles, so the next open re-measures", () => {
    const sheet = sheetPrimitive({ defaultOpen: true });
    sheet.api.measure({ container: 800, content: 500 });
    expect(sheet.get().measured).toBe(true);
    expect(sheet.get().extent).toBe(500);
    sheet.api.dismiss("close-press");
    sheet.api.setPhase("exiting");
    expect(sheet.get().extent).toBe(500);
    sheet.api.setPhase("idle");
    expect(sheet.get().measured).toBe(false);
    expect(sheet.get().extent).toBe(0);
    expect(sheet.part("root")?.attrs["style"]).toBeUndefined();
  });

  it("keeps the body part the adapter fills", () => {
    const sheet = sheetPrimitive({ open: true });
    expect(sheet.part("body")?.attrs).toMatchObject({ "data-part": "body" });
    expect(sheet.part("body")?.attrs["data-slot"]).toBeUndefined();
  });
});
