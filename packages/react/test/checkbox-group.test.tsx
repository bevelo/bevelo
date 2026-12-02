// The checkbox group on the headless path. The primitive owns the set and the
// tab stop; React owns the elements and the focus move the DOM needs.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { CheckboxGroupItem } from "@bevelo/core";
import { CheckboxGroup } from "../src/checkbox-group";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ITEMS: CheckboxGroupItem[] = [
  { id: "email", label: "Email" },
  { id: "sms", label: "SMS", description: "Text message" },
  { id: "push", label: "Push" },
];

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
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

const key = (element: HTMLElement, name: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  act(() => {
    element.dispatchEvent(event);
  });
  return event;
};

describe("CheckboxGroup", () => {
  it("renders a named group with one row per item", () => {
    const view = render(<CheckboxGroup label="Notifications" items={ITEMS} />);
    const group = view.container.firstElementChild as HTMLElement;
    expect(group.tagName).toBe("DIV");
    expect(group.getAttribute("role")).toBe("group");
    expect(group.getAttribute("data-slot")).toBe("checkbox-group");
    expect(group.getAttribute("data-part")).toBe("group");
    expect(group.getAttribute("aria-label")).toBe("Notifications");
    expect(group.getAttribute("data-count")).toBe("3");
    expect(group.getAttribute("data-orientation")).toBe("vertical");
    expect(controls(view.container)).toHaveLength(3);
    expect(controlFor(view.container, "email").getAttribute("aria-label")).toBe("Email");
    expect(
      view.container.querySelectorAll("[data-label]")[1]?.textContent,
    ).toBe("SMS");
    expect(view.container.querySelector("[data-description]")?.textContent).toBe("Text message");
    expect(controlFor(view.container, "email").querySelector('[data-part="indicator"]')).not.toBeNull();
    view.unmount();
  });

  it("puts the tab stop on the first enabled box", () => {
    const view = render(<CheckboxGroup items={ITEMS} />);
    expect(controlFor(view.container, "email").getAttribute("tabindex")).toBe("0");
    expect(controlFor(view.container, "sms").getAttribute("tabindex")).toBe("-1");
    view.unmount();
  });

  it("prefers a chosen box for the tab stop", () => {
    const view = render(<CheckboxGroup items={ITEMS} defaultValue={["push"]} />);
    expect(controlFor(view.container, "push").getAttribute("tabindex")).toBe("0");
    expect(controlFor(view.container, "email").getAttribute("tabindex")).toBe("-1");
    view.unmount();
  });

  it("toggles on a row click and reports ids in item order", () => {
    const onChange = vi.fn();
    const view = render(<CheckboxGroup items={ITEMS} onChange={onChange} />);
    act(() => controlFor(view.container, "push").click());
    expect(onChange).toHaveBeenLastCalledWith(["push"]);
    // A second box clicked first still reports in item order.
    act(() => controlFor(view.container, "email").click());
    expect(onChange).toHaveBeenLastCalledWith(["email", "push"]);
    act(() => controlFor(view.container, "push").click());
    expect(onChange).toHaveBeenLastCalledWith(["email"]);
    expect(controlFor(view.container, "email").getAttribute("aria-checked")).toBe("true");
    view.unmount();
  });

  it("accepts the older callback name", () => {
    const onValueChange = vi.fn();
    const view = render(<CheckboxGroup items={ITEMS} onValueChange={onValueChange} />);
    act(() => controlFor(view.container, "sms").click());
    expect(onValueChange).toHaveBeenCalledWith(["sms"]);
    view.unmount();
  });

  it("renders only the host's list while controlled", () => {
    const onChange = vi.fn();
    const view = render(<CheckboxGroup items={ITEMS} value={["email"]} onChange={onChange} />);
    expect(controlFor(view.container, "email").getAttribute("aria-checked")).toBe("true");
    act(() => controlFor(view.container, "sms").click());
    expect(onChange).toHaveBeenCalledWith(["email", "sms"]);
    // The host did not send the new list, so it does not render.
    expect(controlFor(view.container, "sms").getAttribute("aria-checked")).toBe("false");
    view.rerender(<CheckboxGroup items={ITEMS} value={["email", "sms"]} onChange={onChange} />);
    expect(controlFor(view.container, "sms").getAttribute("aria-checked")).toBe("true");
    view.unmount();
  });

  it("moves the tab stop and focus on the orientation's arrows", () => {
    const view = render(<CheckboxGroup items={ITEMS} />);
    const email = controlFor(view.container, "email");
    act(() => email.focus());
    key(email, "ArrowDown");
    expect(document.activeElement).toBe(controlFor(view.container, "sms"));
    expect(controlFor(view.container, "sms").getAttribute("tabindex")).toBe("0");
    expect(controlFor(view.container, "email").getAttribute("tabindex")).toBe("-1");
    key(controlFor(view.container, "sms"), "End");
    expect(document.activeElement).toBe(controlFor(view.container, "push"));
    key(controlFor(view.container, "push"), "Home");
    expect(document.activeElement).toBe(controlFor(view.container, "email"));
    view.unmount();
  });

  it("clamps at the ends instead of wrapping", () => {
    const view = render(<CheckboxGroup items={ITEMS} />);
    const email = controlFor(view.container, "email");
    act(() => email.focus());
    key(email, "ArrowUp");
    expect(document.activeElement).toBe(email);
    const push = controlFor(view.container, "push");
    act(() => push.focus());
    key(push, "ArrowDown");
    expect(document.activeElement).toBe(push);
    view.unmount();
  });

  it("skips disabled boxes", () => {
    const items: CheckboxGroupItem[] = [
      { id: "a", label: "A" },
      { id: "b", label: "B", disabled: true },
      { id: "c", label: "C" },
    ];
    const view = render(<CheckboxGroup items={items} />);
    expect(controlFor(view.container, "b").getAttribute("tabindex")).toBe("-1");
    expect(controlFor(view.container, "b").getAttribute("aria-disabled")).toBe("true");
    const a = controlFor(view.container, "a");
    act(() => a.focus());
    key(a, "ArrowDown");
    expect(document.activeElement).toBe(controlFor(view.container, "c"));
    view.unmount();
  });

  it("has no tab stop at all while the group is disabled", () => {
    const onChange = vi.fn();
    const view = render(<CheckboxGroup items={ITEMS} disabled onChange={onChange} />);
    expect(controls(view.container).every((c) => c.getAttribute("tabindex") === "-1")).toBe(true);
    expect(view.container.firstElementChild?.getAttribute("data-disabled")).toBe("");
    act(() => controlFor(view.container, "email").click());
    expect(onChange).not.toHaveBeenCalled();
    view.unmount();
  });

  it("toggles the focused box on Space", () => {
    const onChange = vi.fn();
    const view = render(<CheckboxGroup items={ITEMS} onChange={onChange} />);
    const email = controlFor(view.container, "email");
    act(() => email.focus());
    const event = key(email, " ");
    expect(event.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith(["email"]);
    view.unmount();
  });

  it("uses the horizontal pair when the orientation is horizontal", () => {
    const view = render(<CheckboxGroup items={ITEMS} orientation="horizontal" />);
    const email = controlFor(view.container, "email");
    act(() => email.focus());
    key(email, "ArrowDown");
    expect(document.activeElement).toBe(email);
    key(email, "ArrowRight");
    expect(document.activeElement).toBe(controlFor(view.container, "sms"));
    view.unmount();
  });

  it("forwards id, data-* and className to the group", () => {
    const view = render(
      <CheckboxGroup items={ITEMS} id="channels" data-testid="channels" className="stack" />,
    );
    const group = view.container.firstElementChild as HTMLElement;
    expect(group.id).toBe("channels");
    expect(group.getAttribute("data-testid")).toBe("channels");
    expect(group.className).toBe("stack");
    view.unmount();
  });

  it("delegates the group element to a render function", () => {
    const view = render(
      <CheckboxGroup
        items={ITEMS}
        defaultValue={["email"]}
        render={(props, state) => <section {...props} data-render-active={state.activeId} />}
      />,
    );
    const section = view.container.querySelector("section");
    expect(section?.getAttribute("role")).toBe("group");
    expect(section?.getAttribute("data-render-active")).toBe("email");
    view.unmount();
  });
});
