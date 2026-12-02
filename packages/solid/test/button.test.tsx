// The Solid adapter's contract: Solid owns placement and lifetime, the instance
// owns its DOM. These tests assert exactly that seam, against the real components.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { Button } from "../src/button";
import { Icon } from "../src/icon";
import { Input } from "../src/input";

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

function control(root: HTMLDivElement, selector: string): HTMLElement {
  const element = root.querySelector<HTMLElement>(selector);
  if (element === null) {
    throw new Error(`expected to find \`${selector}\` inside the container`);
  }
  return element;
}

describe("Button", () => {
  it("renders the component's button directly, with no adapter container", () => {
    const root = renderView(() => <Button label="Save" />);
    // The headless wrapper places the element itself; the old adapter's
    // `[data-bevelo-container]` div is gone, and the button's own content slot is
    // inside it.
    expect(root.firstElementChild?.tagName).toBe("BUTTON");
    expect(root.querySelector("[data-bevelo-container]")).toBeNull();
    expect(control(root, "button").textContent).toBe("Save");
    expect(control(root, "button").getAttribute("data-state")).toBe("idle");
    expect(control(root, "button").querySelector("[data-slot=content]")).not.toBeNull();
  });

  it("feeds the onClick alias to onPress with the schema prop's arguments", () => {
    const onPress = vi.fn();
    const root = renderView(() => <Button label="Go" onClick={onPress} />);
    control(root, "button").click();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onPress.mock.calls[0]?.[1]).toEqual({ event: expect.anything(), source: "mouse" });
  });

  it("applies a changed prop without recreating the element", () => {
    const [disabled, setDisabled] = createSignal(false);
    // A host component writes the prop back; Solid flushes the effect at the end
    // of the event handler, which is the real update path (no test-only flush).
    const root = renderView(() => (
      <div>
        <button data-host type="button" onclick={() => setDisabled(true)}>host</button>
        <Button label="Go" disabled={disabled()} />
      </div>
    ));
    const element = control(root, "button[data-state]");
    control(root, "[data-host]").click();
    expect(control(root, "button[data-state]")).toBe(element);
    expect(element.hasAttribute("disabled")).toBe(true);
  });

  it("removes the listeners when Solid disposes the component", () => {
    const onPress = vi.fn();
    const root = renderView(() => <Button label="Go" onClick={onPress} />);
    const element = control(root, "button");
    element.click();
    expect(onPress).toHaveBeenCalledTimes(1);
    dispose?.();
    dispose = undefined;
    expect(element.isConnected).toBe(false);
    element.click();
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("Input", () => {
  it("follows the host when a controlled value is written back", () => {
    const [value, setValue] = createSignal("a");
    const root = renderView(() => (
      <div>
        <button data-host type="button" onclick={() => setValue("from the host")}>host</button>
        <Input value={value()} />
      </div>
    ));
    const element = control(root, "input") as HTMLInputElement;
    expect(element.value).toBe("a");
    control(root, "[data-host]").click();
    expect(element.value).toBe("from the host");
  });

  it("reports typed input through the onChange alias", () => {
    const onValueChange = vi.fn();
    const root = renderView(() => <Input onChange={onValueChange} />);
    const element = control(root, "input") as HTMLInputElement;
    element.value = "typed";
    element.dispatchEvent(new Event("input", { bubbles: true }));
    expect(onValueChange).toHaveBeenCalledWith("typed");
  });
});

describe("content slot", () => {
  it("portals Solid children into the component's content slot", () => {
    const root = renderView(() => (
      <Button label="Download">
        <Icon name="check" label="check" />
      </Button>
    ));
    const button = control(root, "button");
    const slot = button.querySelector('[data-slot="content"]');
    expect(slot).not.toBeNull();
    // A real kit component, not a copied description: Solid rendered the Icon and
    // the portal put Solid's node inside the button's own slot element.
    expect(slot?.querySelector("svg")).not.toBeNull();
    expect(button.textContent).toBe("Download");
  });

  it("still accepts description children on the same component", () => {
    const root = renderView(() => (
      <Button children={[{ tag: "b", children: ["bold"] }]} />
    ));
    expect(control(root, "button").querySelector("b")?.textContent).toBe("bold");
  });
});