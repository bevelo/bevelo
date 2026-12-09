// The dialog, popover and menu bindings through the kernel's slot bind, with a host that
// renders synchronously on every state change, the way the web elements do.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { bindPart } from "../src/kernel/bind";
import { dialogPrimitive } from "../src/primitives/dialog";
import { menuPrimitive } from "../src/primitives/menu";
import { popoverPrimitive } from "../src/primitives/popover";
import type { PrimitiveInstance, PrimitiveOptions } from "../src/primitive";

type Attrs = Record<string, unknown>;

const cleanups: (() => void)[] = [];

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
  document.body.innerHTML = "";
});

/** A connected panel element holding one button. */
function panelElement(): { panel: HTMLElement; control: HTMLButtonElement } {
  const panel = document.createElement("div");
  const control = document.createElement("button");
  panel.append(control);
  document.body.append(panel);
  return { panel, control };
}

/** The first render that shows the panel closed, the panel bound and opened before it. */
function firstClosedRender<Options extends PrimitiveOptions, State>(
  instance: PrimitiveInstance<Options, State, { open(): void; close(): unknown }>,
): Attrs | undefined {
  // The host subscribes before the binding exists, so it hears every change first
  // unless the binding is given an earlier place.
  const rendered: Attrs[] = [];
  cleanups.push(instance.subscribe(() => rendered.push({ ...instance.part("root")?.attrs })));
  const { panel } = panelElement();
  const bound = bindPart(instance, "root", panel);
  cleanups.push(() => bound.dispose(), () => instance.dispose());
  instance.api.open();
  bound.sync();
  rendered.length = 0;
  instance.api.close();
  return rendered.find((attrs) => attrs["data-state"] === "closed");
}

describe("an overlay's close", () => {
  it("renders the dialog's exit in the render that closes it, not hidden", () => {
    const first = firstClosedRender(dialogPrimitive({}));
    expect(first).toMatchObject({ "data-state": "closed", "data-ending-style": "" });
    expect(first?.["hidden"]).toBeUndefined();
  });

  it("renders the popover's exit in the render that closes it, not hidden", () => {
    const first = firstClosedRender(popoverPrimitive({}));
    expect(first).toMatchObject({ "data-state": "closed", "data-ending-style": "" });
    expect(first?.["hidden"]).toBeUndefined();
  });

  it("renders the menu's exit in the render that closes it, not hidden", () => {
    const first = firstClosedRender(menuPrimitive({ items: [{ id: "rename", label: "Rename" }] }));
    expect(first).toMatchObject({ "data-state": "closed", "data-ending-style": "" });
    expect(first?.["hidden"]).toBeUndefined();
  });
});

describe("a popover that moves focus in", () => {
  function openPopover(): {
    trigger: HTMLButtonElement;
    control: HTMLButtonElement;
    instance: ReturnType<typeof popoverPrimitive>;
    bound: ReturnType<typeof bindPart>;
  } {
    const trigger = document.createElement("button");
    document.body.append(trigger);
    trigger.focus();
    const instance = popoverPrimitive({ anchor: () => trigger });
    const { control } = panelElement();
    const panel = control.parentElement as HTMLElement;
    const bound = bindPart(instance, "root", panel);
    cleanups.push(() => bound.dispose(), () => instance.dispose());
    instance.api.open();
    bound.sync();
    expect(document.activeElement).toBe(control);
    return { trigger, control, instance, bound };
  }

  it("hands focus back to the element that had it when it closes", () => {
    const { trigger, instance, bound } = openPopover();

    instance.api.close();
    bound.sync();
    expect(document.activeElement).toBe(trigger);
  });

  it("treats a press on a function-resolved trigger as inside", () => {
    const { trigger, instance } = openPopover();

    trigger.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, composed: true }));
    expect(instance.api.isOpen()).toBe(true);
  });

  it("returns focus after an outside press on empty space once the press is over", async () => {
    const { trigger, control, instance, bound } = openPopover();
    const empty = document.createElement("div");
    document.body.append(empty);

    empty.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, composed: true }));
    expect(instance.api.isOpen()).toBe(false);
    bound.sync();
    expect(document.activeElement).toBe(control);
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.activeElement).toBe(trigger);
  });

  it("leaves focus on a focusable element an outside press reached", () => {
    const { trigger, instance, bound } = openPopover();
    const field = document.createElement("input");
    document.body.append(field);

    field.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, composed: true }));
    expect(instance.api.isOpen()).toBe(false);
    field.focus();
    bound.sync();
    expect(document.activeElement).toBe(field);
    expect(document.activeElement).not.toBe(trigger);
  });
});

describe("a menu that took focus", () => {
  function openMenu(): { trigger: HTMLButtonElement; instance: ReturnType<typeof menuPrimitive> } {
    const trigger = document.createElement("button");
    document.body.append(trigger);
    trigger.focus();
    const instance = menuPrimitive({ items: [{ id: "rename", label: "Rename" }], anchor: () => trigger });
    const { panel, control } = panelElement();
    const bound = bindPart(instance, "root", panel);
    cleanups.push(() => bound.dispose(), () => instance.dispose());
    instance.api.open();
    bound.sync();
    control.focus();
    return { trigger, instance };
  }

  it("hands focus back to its trigger when it closes", () => {
    const { trigger, instance } = openMenu();
    instance.api.close();
    expect(document.activeElement).toBe(trigger);
  });

  it("claims the Enter that chooses a row, so the key cannot press the trigger it focused", () => {
    const trigger = document.createElement("button");
    document.body.append(trigger);
    trigger.focus();
    const instance = menuPrimitive({ items: [{ id: "rename", label: "Rename" }], anchor: () => trigger });
    const panel = document.createElement("div");
    const row = document.createElement("div");
    row.setAttribute("role", "menuitem");
    row.setAttribute("data-menu-key", "rename");
    row.tabIndex = 0;
    panel.append(row);
    document.body.append(panel);
    const bound = bindPart(instance, "root", panel);
    cleanups.push(() => bound.dispose(), () => instance.dispose());
    instance.api.open();
    bound.sync();
    row.focus();

    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    row.dispatchEvent(enter);
    expect(instance.api.isOpen()).toBe(false);
    expect(enter.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });

  it("focuses its first row on the commit that shows the panel, not one before it", () => {
    const instance = menuPrimitive({ items: [{ id: "rename", label: "Rename" }] });
    const panel = document.createElement("div");
    const row = document.createElement("div");
    row.setAttribute("role", "menuitem");
    row.setAttribute("data-menu-key", "rename");
    row.tabIndex = -1;
    panel.append(row);
    panel.hidden = true;
    document.body.append(panel);
    const bound = bindPart(instance, "root", panel);
    cleanups.push(() => bound.dispose(), () => instance.dispose());

    instance.api.open();
    bound.sync();
    expect(instance.get().pendingFocus).toBeDefined();

    panel.hidden = false;
    bound.sync();
    expect(document.activeElement).toBe(row);
    expect(instance.get().pendingFocus).toBeUndefined();
  });

  it("leaves a press outside to the page and keeps focus off the trigger", () => {
    const { trigger, instance } = openMenu();
    const field = document.createElement("input");
    document.body.append(field);
    const press = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
    field.dispatchEvent(press);
    expect(instance.api.isOpen()).toBe(false);
    expect(press.defaultPrevented).toBe(false);
    expect(document.activeElement).not.toBe(trigger);
  });
});
