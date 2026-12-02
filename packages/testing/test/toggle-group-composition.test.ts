// Composition proof: formatting buttons with no primitive. The binding owns
// pressed state and aria-pressed; roving owns arrows. In a toolbar the larger
// toolbar scope owns arrows, proving toggle semantics and focus scope separate.

import { bindToggleGroup, createRovingFocus } from "@bevelo/core";
import type { ToggleGroupBinding, ToggleGroupBindingOptions } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

function key(target: Element, keyName: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function renderGroup(
  options: ToggleGroupBindingOptions = {},
  values = ["bold", "italic", "underline"],
  setup?: (root: HTMLElement) => void,
): {
  readonly root: HTMLElement;
  readonly buttons: HTMLButtonElement[];
  readonly behavior: ToggleGroupBinding;
} {
  const root = document.createElement("div");
  for (const value of values) {
    const button = document.createElement("button");
    button.setAttribute("data-toggle-group-item", "");
    button.setAttribute("data-value", value);
    button.textContent = value;
    root.append(button);
  }
  setup?.(root);
  document.body.append(root);
  const behavior = bindToggleGroup(root, options);
  return { root, buttons: [...root.querySelectorAll("button")], behavior };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("toggle-group composition", () => {
  it("writes group and pressed facts without owning tabindex", () => {
    const { root, buttons, behavior } = renderGroup({ orientation: "horizontal" });

    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("aria-orientation")).toBe("horizontal");
    expect(root.getAttribute("data-type")).toBe("single");
    expect(buttons[0]?.type).toBe("button");
    expect(buttons[0]?.getAttribute("aria-pressed")).toBe("false");
    expect(buttons[0]?.getAttribute("data-state")).toBe("off");
    expect(buttons[0]?.hasAttribute("tabindex")).toBe(false);
    expect(behavior.values()).toEqual([]);
  });

  it("standalone composition uses group-local roving: arrows move focus, not value", () => {
    const { root, buttons, behavior } = renderGroup();
    const roving = createRovingFocus(root, { itemSelector: "[data-toggle-group-item]" });

    buttons[0]?.focus();
    key(buttons[0] as Element, "ArrowRight");
    expect(document.activeElement).toBe(buttons[1]);
    expect(behavior.values()).toEqual([]);

    buttons[1]?.click();
    expect(behavior.values()).toEqual(["italic"]);
    expect(buttons[1]?.getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(buttons[1]);
    roving.destroy();
  });

  it("single mode replaces the pressed value and pressing it again leaves none", () => {
    const { buttons, behavior } = renderGroup();

    buttons[0]?.click();
    expect(behavior.values()).toEqual(["bold"]);
    buttons[1]?.click();
    expect(behavior.values()).toEqual(["italic"]);
    expect(buttons[0]?.getAttribute("aria-pressed")).toBe("false");
    buttons[1]?.click();
    expect(behavior.values()).toEqual([]);
  });

  it("multiple mode keeps a set of independently pressed buttons", () => {
    const { buttons, behavior } = renderGroup({ type: "multiple" });

    buttons[2]?.click();
    buttons[0]?.click();
    expect(behavior.values()).toEqual(["underline", "bold"]);
    buttons[2]?.click();
    expect(behavior.values()).toEqual(["bold"]);
  });

  it("controlled value is reported but not written until the host answers", () => {
    let controlled: readonly string[] = [];
    const reported: (readonly string[])[] = [];
    const { buttons, behavior } = renderGroup({
      value: () => controlled,
      onChange: (values) => reported.push(values),
    });

    buttons[0]?.click();
    expect(reported).toEqual([["bold"]]);
    expect(behavior.values()).toEqual([]);
    expect(buttons[0]?.getAttribute("aria-pressed")).toBe("false");

    controlled = ["bold"];
    behavior.refresh();
    expect(behavior.values()).toEqual(["bold"]);
    expect(buttons[0]?.getAttribute("aria-pressed")).toBe("true");
  });

  it("group-disabled presses are consumed before host click handlers", () => {
    const onChange = vi.fn();
    const hostClick = vi.fn();
    const { root, buttons, behavior } = renderGroup({ disabled: true, onChange });
    root.addEventListener("click", hostClick);

    buttons[0]?.click();
    expect(behavior.values()).toEqual([]);
    expect(onChange).not.toHaveBeenCalled();
    expect(hostClick).not.toHaveBeenCalled();
    expect(buttons[0]?.getAttribute("aria-disabled")).toBe("true");
    expect(root.hasAttribute("data-disabled")).toBe(true);
  });

  it("a host-disabled button cannot be pressed or re-enabled by binding output feedback", () => {
    const { root, buttons, behavior } = renderGroup({}, undefined, (element) => {
      element.children[1]?.setAttribute("aria-disabled", "true");
    });
    const italic = buttons[1];
    behavior.refresh();

    italic?.click();
    expect(behavior.values()).toEqual([]);
    expect(italic?.getAttribute("aria-disabled")).toBe("true");

    behavior.refresh();
    italic?.click();
    expect(behavior.values()).toEqual([]);
    expect(root.querySelectorAll("[data-disabled]")).toHaveLength(1);
  });

  it("refresh adopts dynamically added buttons and setValue is not a user gesture", () => {
    const onChange = vi.fn();
    const { root, behavior } = renderGroup({ type: "multiple", onChange });
    const added = document.createElement("button");
    added.setAttribute("data-toggle-group-item", "");
    added.setAttribute("data-value", "strike");
    added.textContent = "strike";
    root.append(added);

    behavior.setValue(["strike", "bold"]);
    behavior.refresh();
    expect(onChange).not.toHaveBeenCalled();
    expect(behavior.pressed("strike")).toBe(true);
    expect(added.getAttribute("aria-pressed")).toBe("true");

    added.click();
    expect(onChange).toHaveBeenLastCalledWith(["bold"]);
  });

  it("inside a toolbar the outer roving scope owns arrows across group and non-group controls", () => {
    const toolbar = document.createElement("div");
    toolbar.setAttribute("role", "toolbar");
    const undo = document.createElement("button");
    undo.className = "toolbar-item";
    undo.textContent = "undo";
    const group = document.createElement("div");
    for (const value of ["bold", "italic"]) {
      const button = document.createElement("button");
      button.className = "toolbar-item";
      button.setAttribute("data-toggle-group-item", "");
      button.setAttribute("data-value", value);
      button.textContent = value;
      group.append(button);
    }
    toolbar.append(undo, group);
    document.body.append(toolbar);

    const behavior = bindToggleGroup(group);
    const roving = createRovingFocus(toolbar, { itemSelector: ".toolbar-item" });
    const bold = group.children[0] as HTMLElement;
    const italic = group.children[1] as HTMLElement;

    undo.focus();
    key(undo, "ArrowRight");
    expect(document.activeElement).toBe(bold);
    key(bold, "ArrowRight");
    expect(document.activeElement).toBe(italic);

    italic.click();
    expect(behavior.values()).toEqual(["italic"]);
    const stops = [...toolbar.querySelectorAll(".toolbar-item")].filter((item) => item.getAttribute("tabindex") === "0");
    expect(stops).toHaveLength(1);
    expect(stops[0]).toBe(italic);
    roving.destroy();
  });

  it("nested toggle groups are scoped so only the innermost group answers a press", () => {
    const outer = document.createElement("div");
    const outerButton = document.createElement("button");
    outerButton.setAttribute("data-toggle-group-item", "");
    outerButton.setAttribute("data-value", "outer");
    const inner = document.createElement("div");
    const innerButton = document.createElement("button");
    innerButton.setAttribute("data-toggle-group-item", "");
    innerButton.setAttribute("data-value", "inner");
    inner.append(innerButton);
    outer.append(outerButton, inner);
    document.body.append(outer);

    const innerChanges: (readonly string[])[] = [];
    const outerChanges: (readonly string[])[] = [];
    const innerGroup = bindToggleGroup(inner, { onChange: (values) => innerChanges.push(values) });
    const outerGroup = bindToggleGroup(outer, { type: "multiple", onChange: (values) => outerChanges.push(values) });
    outerGroup.refresh();

    innerButton.click();
    expect(innerGroup.values()).toEqual(["inner"]);
    expect(innerChanges).toEqual([["inner"]]);
    expect(outerGroup.values()).toEqual([]);
    expect(outerChanges).toEqual([]);
    innerGroup.dispose();
    outerGroup.dispose();
  });

  it("dispose removes activation ownership while leaving written DOM facts", () => {
    const { buttons, behavior } = renderGroup();
    buttons[0]?.click();
    expect(behavior.values()).toEqual(["bold"]);

    behavior.dispose();
    buttons[1]?.click();
    expect(behavior.values()).toEqual(["bold"]);
    expect(buttons[0]?.getAttribute("aria-pressed")).toBe("true");
  });
});
