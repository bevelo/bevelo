// The number input on Svelte: a group around a plain text field and its step
// buttons, typing that settles on commit, keys, a bound value, and the form value.
import { flushSync, mount, unmount } from "svelte";
import type { Component } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import NumberInput from "../src/number-input.svelte";
import BindHarness from "./form-bind-harness.svelte";

const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

function mountNumber(
  props: Record<string, unknown>,
  component: Component<never> = NumberInput as Component<never>,
): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(component, { target, props: props as never }) as never);
  flushSync();
  return target;
}

const field = (root: ParentNode) => root.querySelector<HTMLInputElement>('[data-slot="number-input-control"]')!;

const key = (element: Element, name: string, kind: "keydown" | "keyup" = "keydown"): void => {
  element.dispatchEvent(new KeyboardEvent(kind, { key: name, bubbles: true, cancelable: true }));
  flushSync();
};

const type = (element: HTMLInputElement, value: string): void => {
  element.value = value;
  element.dispatchEvent(new InputEvent("input", { bubbles: true }));
  flushSync();
};

describe("svelte number input", () => {
  it("renders a group with the decrement button, a text field and the increment button", () => {
    const view = mountNumber({ label: "Seats", defaultValue: 3, min: 1, max: 8, name: "seats" });
    const group = view.querySelector('[data-slot="number-input-group"]')!;
    expect(group.getAttribute("role")).toBe("group");
    expect([...group.children].map((child) => child.getAttribute("data-slot"))).toEqual([
      "number-input-decrement",
      "number-input-control",
      "number-input-increment",
    ]);
    expect(field(view).type).toBe("text");
    expect(field(view).value).toBe("3");
    expect(field(view).getAttribute("aria-label")).toBe("Seats");
    expect(view.querySelector<HTMLInputElement>('input[type="hidden"]')?.value).toBe("3");
  });

  it("follows typing and settles it when focus leaves", () => {
    const onCommit = vi.fn();
    const view = mountNumber({ defaultValue: 3, min: 1, max: 8, onCommit });
    type(field(view), "99");
    field(view).dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    flushSync();
    expect(field(view).value).toBe("8");
    expect(onCommit).toHaveBeenCalledWith(8, expect.objectContaining({ reason: "input-commit" }));
  });

  it("steps with the keys and commits as the key comes up", () => {
    const onCommit = vi.fn();
    const view = mountNumber({ defaultValue: 3, min: 1, max: 8, onCommit });
    key(field(view), "PageUp");
    expect(field(view).value).toBe("8");
    key(field(view), "PageUp", "keyup");
    expect(onCommit).toHaveBeenCalledWith(8, expect.objectContaining({ reason: "step-key" }));
  });

  it("writes a step back through bind:value, and a refused write keeps the value", () => {
    const view = mountNumber({ kind: "number-input", initial: 4 }, BindHarness as Component<never>);
    key(field(view), "ArrowUp");
    expect(field(view).value).toBe("5");
    const refused = mountNumber({ kind: "number-input", initial: 4, refuse: true }, BindHarness as Component<never>);
    key(field(refused), "ArrowUp");
    expect(field(refused).value).toBe("4");
  });
});
