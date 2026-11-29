// The Solid toggle, on the headless primitive: the button, the alias, the
// controlled value, the disabled guard and the icon channel.

import { createSignal } from "solid-js";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Toggle } from "../src/toggle";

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

function button(root: ParentNode): HTMLButtonElement {
  const element = root.querySelector<HTMLButtonElement>("[data-slot=toggle]");
  if (element === null) {
    throw new Error("expected the toggle's button");
  }
  return element;
}

describe("Toggle", () => {
  it("renders one native button with aria-pressed", () => {
    const root = renderView(() => <Toggle label="Bold" />);
    const element = button(root);
    expect(element.tagName).toBe("BUTTON");
    expect(element.getAttribute("type")).toBe("button");
    expect(element.getAttribute("aria-pressed")).toBe("false");
    expect(element.getAttribute("data-state")).toBe("off");
    expect(element.textContent).toBe("Bold");
  });

  it("toggles on click and reports the next value", () => {
    const onChange = vi.fn();
    const root = renderView(() => <Toggle label="Bold" onChange={onChange} />);
    button(root).click();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(button(root).getAttribute("aria-pressed")).toBe("true");
  });

  it("accepts onPressedChange as the same event", () => {
    const onPressedChange = vi.fn();
    const root = renderView(() => (
      <Toggle label="Bold" onPressedChange={onPressedChange} />
    ));
    button(root).click();
    expect(onPressedChange).toHaveBeenCalledWith(true);
    expect(button(root).getAttribute("data-state")).toBe("on");
  });

  it("renders the host's controlled value and reports without applying", () => {
    const onChange = vi.fn();
    const root = renderView(() => (
      <Toggle label="Bold" pressed={false} onChange={onChange} />
    ));
    button(root).click();
    expect(onChange).toHaveBeenCalledWith(true);
    expect(button(root).getAttribute("aria-pressed")).toBe("false");
  });

  it("follows a controlled signal", () => {
    const [pressed, setPressed] = createSignal(false);
    const root = renderView(() => <Toggle label="Bold" pressed={pressed()} />);
    expect(button(root).getAttribute("aria-pressed")).toBe("false");
    setPressed(true);
    expect(button(root).getAttribute("aria-pressed")).toBe("true");
  });

  it("refuses every activation path while disabled", () => {
    const onChange = vi.fn();
    const root = renderView(() => <Toggle label="Bold" disabled onChange={onChange} />);
    const element = button(root);
    expect(element.hasAttribute("disabled")).toBe(true);
    expect(element.getAttribute("aria-disabled")).toBe("true");
    element.click();
    expect(onChange).not.toHaveBeenCalled();
    expect(element.getAttribute("aria-pressed")).toBe("false");
  });

  it("mounts Solid content inside the icon part, hidden from the name", () => {
    const root = renderView(() => (
      <Toggle label="Bold" icon={<span data-glyph="">B</span>} />
    ));
    const icon = root.querySelector<HTMLElement>('[data-slot="toggle-icon"]');
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.querySelector("[data-glyph]")?.textContent).toBe("B");
    expect(button(root).textContent).toBe("BBold");
  });

  it("mounts a description icon, the channel the prop had before", () => {
    const root = renderView(() => (
      <Toggle
        label="Bold"
        icon={[{ tag: "span", attrs: { "data-glyph": "B" }, children: ["B"] }]}
      />
    ));
    expect(root.querySelector("[data-glyph]")?.textContent).toBe("B");
    expect(button(root).textContent).toBe("BBold");
  });

  it("lets an icon-only toggle carry the name", () => {
    const root = renderView(() => <Toggle icon={<span>★</span>} />);
    expect(
      root.querySelector('[data-slot="toggle-icon"]')?.hasAttribute("aria-hidden"),
    ).toBe(false);
    expect(button(root).textContent).toBe("★");
  });

  it("renders a description icon as real markup, like the generated wrapper", () => {
    const root = renderView(() => (
      <Toggle
        label="Bold"
        icon={[{ tag: "svg", attrs: { viewBox: "0 0 16 16" }, children: [{ tag: "path", attrs: { d: "M0 0L8 8" } }] }]}
      />
    ));
    expect(root.querySelector("svg path")).not.toBeNull();
    expect(button(root).textContent).toBe("Bold");
  });
});
