// The checkbox group's selection order, roving tab stop, and keyboard grammar in svelte.
import { flushSync, mount, unmount } from "svelte";
import type { Component } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import CheckboxGroup from "../src/checkbox-group.svelte";
import BindHarness from "./form-bind-harness.svelte";

const ITEMS = [
  { id: "email", label: "Email" },
  { id: "sms", label: "SMS", description: "Text message" },
  { id: "push", label: "Push" },
];
const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});
function mountGroup(
  props: Record<string, unknown>,
  component: Component<never> = CheckboxGroup as Component<never>,
): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(component, { target, props: props as never }) as never);
  flushSync();
  return target;
}
const controls = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('[role="checkbox"]')];
const controlFor = (root: ParentNode, id: string): HTMLElement => {
  const control = controls(root).find((node) => node.getAttribute("data-value") === id);
  if (control === undefined) throw new Error(`no control for ${id}`);
  return control;
};
const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
};
const key = (element: Element, key: string): void => {
  element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  flushSync();
};

describe("svelte checkbox group", () => {
  it("renders a named group with one row per item", () => {
    const view = mountGroup({ label: "Notifications", items: ITEMS });
    const group = view.firstElementChild as HTMLElement;
    expect(group.getAttribute("role")).toBe("group");
    expect(group.getAttribute("aria-label")).toBe("Notifications");
    expect(group.getAttribute("data-count")).toBe("3");
    expect(controls(view)).toHaveLength(3);
    expect(controlFor(view, "sms").getAttribute("aria-label")).toBe("SMS");
    expect(view.querySelector("[data-description]")?.textContent).toBe("Text message");
  });

  it("puts the tab stop on the first box and moves it on clicks", () => {
    const onChange = vi.fn();
    const view = mountGroup({ items: ITEMS, onChange });
    expect(controlFor(view, "email").getAttribute("tabindex")).toBe("0");
    click(controlFor(view, "push"));
    expect(onChange).toHaveBeenCalledWith(["push"], expect.objectContaining({ reason: expect.any(String) }));
    expect(controlFor(view, "push").getAttribute("tabindex")).toBe("0");
    expect(controlFor(view, "email").getAttribute("tabindex")).toBe("-1");
  });

  it("reports ids in item order", () => {
    const onChange = vi.fn();
    const view = mountGroup({ items: ITEMS, onChange });
    click(controlFor(view, "push"));
    click(controlFor(view, "email"));
    expect(onChange).toHaveBeenLastCalledWith(["email", "push"], expect.objectContaining({ reason: expect.any(String) }));
  });

  it("keeps a controlled list", () => {
    const onChange = vi.fn();
    const view = mountGroup(
      { kind: "checkbox-group", initial: ["email"], refuse: true, props: { items: ITEMS, onChange } },
      BindHarness,
    );
    expect(controlFor(view, "email").getAttribute("aria-checked")).toBe("true");
    click(controlFor(view, "sms"));
    expect(onChange).toHaveBeenCalledWith(["email", "sms"], expect.objectContaining({ reason: expect.any(String) }));
    expect(controlFor(view, "sms").getAttribute("aria-checked")).toBe("false");
  });

  it("moves focus and the tab stop on the vertical arrows", () => {
    const view = mountGroup({ items: ITEMS });
    const email = controlFor(view, "email");
    email.focus();
    key(email, "ArrowDown");
    expect(document.activeElement).toBe(controlFor(view, "sms"));
    expect(controlFor(view, "sms").getAttribute("tabindex")).toBe("0");
    key(controlFor(view, "sms"), "End");
    expect(document.activeElement).toBe(controlFor(view, "push"));
  });

  it("skips disabled boxes and clamps", () => {
    const items = [
      { id: "a", label: "A" },
      { id: "b", label: "B", disabled: true },
      { id: "c", label: "C" },
    ];
    const view = mountGroup({ items });
    const a = controlFor(view, "a");
    a.focus();
    key(a, "ArrowDown");
    expect(document.activeElement).toBe(controlFor(view, "c"));
    key(controlFor(view, "c"), "ArrowDown");
    expect(document.activeElement).toBe(controlFor(view, "c"));
  });

  it("toggles the focused box on Space and removes tab stops while disabled", () => {
    const onChange = vi.fn();
    const view = mountGroup({ items: ITEMS, onChange });
    const email = controlFor(view, "email");
    email.focus();
    key(email, " ");
    expect(onChange).toHaveBeenCalledWith(["email"], expect.objectContaining({ reason: expect.any(String) }));

    const disabledView = mountGroup({ items: ITEMS, disabled: true });
    expect(controls(disabledView).every((control) => control.getAttribute("tabindex") === "-1")).toBe(true);
  });
});
