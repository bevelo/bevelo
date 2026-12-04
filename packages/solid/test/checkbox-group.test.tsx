// The checkbox group on Solid's headless path.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import type { CheckboxGroupItem } from "@bevelo/core";
import { CheckboxGroup } from "../src/checkbox-group";

const ITEMS: CheckboxGroupItem[] = [
  { id: "email", label: "Email" },
  { id: "sms", label: "SMS", description: "Text message" },
  { id: "push", label: "Push" },
];

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

const controls = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[role="checkbox"]'),
];

const controlFor = (root: HTMLElement, id: string): HTMLElement => {
  const found = controls(root).find((control) => control.getAttribute("data-value") === id);
  if (found === undefined) {
    throw new Error(`no control for ${id}`);
  }
  return found;
};

const key = (element: HTMLElement, name: string): void => {
  element.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
};

describe("Solid CheckboxGroup", () => {
  it("renders a named group with one row per item", () => {
    const view = renderView(() => <CheckboxGroup label="Notifications" items={ITEMS} />);
    const group = view.firstElementChild as HTMLElement;
    expect(group.getAttribute("role")).toBe("group");
    expect(group.getAttribute("data-part")).toBe("group");
    expect(group.getAttribute("aria-label")).toBe("Notifications");
    expect(group.getAttribute("data-count")).toBe("3");
    expect(controls(view)).toHaveLength(3);
    expect(controlFor(view, "sms").getAttribute("aria-label")).toBe("SMS");
    expect(view.querySelector("[data-description]")?.textContent).toBe("Text message");
    expect(controlFor(view, "email").querySelector('[data-part="indicator"]')).not.toBeNull();
  });

  it("puts the tab stop on the first box and moves it on clicks", () => {
    const onChange = vi.fn();
    const view = renderView(() => <CheckboxGroup items={ITEMS} onChange={onChange} />);
    expect(controlFor(view, "email").getAttribute("tabindex")).toBe("0");
    controlFor(view, "push").click();
    expect(onChange).toHaveBeenCalledWith(["push"], expect.objectContaining({ reason: expect.any(String) }));
    expect(controlFor(view, "push").getAttribute("tabindex")).toBe("0");
    expect(controlFor(view, "email").getAttribute("tabindex")).toBe("-1");
  });

  it("reports ids in item order", () => {
    const onChange = vi.fn();
    const view = renderView(() => <CheckboxGroup items={ITEMS} onChange={onChange} />);
    controlFor(view, "push").click();
    controlFor(view, "email").click();
    expect(onChange).toHaveBeenLastCalledWith(["email", "push"], expect.objectContaining({ reason: expect.any(String) }));
  });

  it("keeps a controlled list", () => {
    const [value, setValue] = createSignal<readonly string[]>(["email"]);
    const onChange = vi.fn();
    const view = renderView(() => (
      <CheckboxGroup items={ITEMS} value={value()} onChange={onChange} />
    ));
    expect(controlFor(view, "email").getAttribute("aria-checked")).toBe("true");
    controlFor(view, "sms").click();
    expect(onChange).toHaveBeenCalledWith(["email", "sms"], expect.objectContaining({ reason: expect.any(String) }));
    expect(controlFor(view, "sms").getAttribute("aria-checked")).toBe("false");
    setValue(["email", "sms"]);
    expect(controlFor(view, "sms").getAttribute("aria-checked")).toBe("true");
  });

  it("moves focus and the tab stop on the vertical arrows", () => {
    const view = renderView(() => <CheckboxGroup items={ITEMS} />);
    const email = controlFor(view, "email");
    email.focus();
    key(email, "ArrowDown");
    expect(document.activeElement).toBe(controlFor(view, "sms"));
    expect(controlFor(view, "sms").getAttribute("tabindex")).toBe("0");
    key(controlFor(view, "sms"), "End");
    expect(document.activeElement).toBe(controlFor(view, "push"));
  });

  it("skips disabled boxes and clamps", () => {
    const items: CheckboxGroupItem[] = [
      { id: "a", label: "A" },
      { id: "b", label: "B", disabled: true },
      { id: "c", label: "C" },
    ];
    const view = renderView(() => <CheckboxGroup items={items} />);
    const a = controlFor(view, "a");
    a.focus();
    key(a, "ArrowDown");
    expect(document.activeElement).toBe(controlFor(view, "c"));
    key(controlFor(view, "c"), "ArrowDown");
    expect(document.activeElement).toBe(controlFor(view, "c"));
  });

  it("toggles the focused box on Space", () => {
    const onChange = vi.fn();
    const view = renderView(() => <CheckboxGroup items={ITEMS} onChange={onChange} />);
    const email = controlFor(view, "email");
    email.focus();
    key(email, " ");
    expect(onChange).toHaveBeenCalledWith(["email"], expect.objectContaining({ reason: expect.any(String) }));
  });

  it("has no tab stop while the group is disabled", () => {
    const view = renderView(() => <CheckboxGroup items={ITEMS} disabled />);
    expect(controls(view).every((c) => c.getAttribute("tabindex") === "-1")).toBe(true);
  });

  it("forwards id and data-* to the group", () => {
    const view = renderView(() => (
      <CheckboxGroup items={ITEMS} id="channels" data-testid="channels" class="stack" />
    ));
    const group = view.firstElementChild as HTMLElement;
    expect(group.id).toBe("channels");
    expect(group.getAttribute("data-testid")).toBe("channels");
    expect(group.className).toBe("stack");
  });
});
