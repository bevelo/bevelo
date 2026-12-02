// Fourth composition proof: click-selection joins the channel rail. Roving owns
// the keys, typeahead owns typing, bindSelection owns the presses — three
// behaviors on one container, each oblivious to the others.

import { bindSelection, createRovingFocus } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

function renderRail(names: readonly string[]): HTMLElement {
  const root = document.createElement("div");
  root.setAttribute("role", "listbox");
  for (const name of names) {
    const item = document.createElement("div");
    item.setAttribute("role", "option");
    item.textContent = name;
    item.dataset.value = name;
    root.append(item);
  }
  document.body.append(root);
  return root;
}

function click(target: Element, init: MouseEventInit = {}): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
}

afterEach(() => {
  document.body.innerHTML = "";
});

const NAMES = ["alpha", "beta", "gamma", "delta"] as const;

describe("selection composition", () => {
  it("plain click selects one row and writes aria-selected", () => {
    const root = renderRail([...NAMES]);
    bindSelection(root, { itemSelector: '[role="option"]' });
    click(root.children[1] as Element);
    expect((root.children[1] as Element).getAttribute("aria-selected")).toBe("true");
    expect((root.children[0] as Element).getAttribute("aria-selected")).toBe("false");
  });

  it("ctrl-click toggles rows in and out of a multiple selection", () => {
    const root = renderRail([...NAMES]);
    const binding = bindSelection(root, { itemSelector: '[role="option"]' });
    click(root.children[0] as Element, { ctrlKey: true });
    click(root.children[2] as Element, { ctrlKey: true });
    expect(binding.selection().ids).toEqual(["alpha", "gamma"]);
    click(root.children[0] as Element, { ctrlKey: true });
    expect(binding.selection().ids).toEqual(["gamma"]);
  });

  it("shift-click extends a range from the anchor in DOM order", () => {
    const root = renderRail([...NAMES]);
    const binding = bindSelection(root, { itemSelector: '[role="option"]' });
    click(root.children[0] as Element);
    click(root.children[2] as Element, { shiftKey: true });
    expect(binding.selection().ids).toEqual(["alpha", "beta", "gamma"]);
  });

  it("single mode replaces rather than accumulates", () => {
    const root = renderRail([...NAMES]);
    const binding = bindSelection(root, { itemSelector: '[role="option"]', mode: "single" });
    click(root.children[0] as Element);
    click(root.children[2] as Element);
    expect(binding.selection().ids).toEqual(["gamma"]);
  });

  it("disabled rows cannot be pressed into the selection", () => {
    const root = renderRail([...NAMES]);
    (root.children[1] as HTMLElement).setAttribute("aria-disabled", "true");
    const binding = bindSelection(root, { itemSelector: '[role="option"]' });
    click(root.children[1] as Element);
    expect(binding.selection().ids).toEqual([]);
  });

  it("onChange reports every mutation and set() adopts host state", () => {
    const root = renderRail([...NAMES]);
    const seen: string[][] = [];
    const binding = bindSelection(root, {
      itemSelector: '[role="option"]',
      onChange: (selection) => seen.push([...selection.ids]),
    });
    click(root.children[3] as Element);
    expect(seen).toEqual([["delta"]]);
    binding.set({ ids: ["beta"], anchor: "beta" });
    expect((root.children[1] as Element).getAttribute("aria-selected")).toBe("true");
    expect((root.children[3] as Element).getAttribute("aria-selected")).toBe("false");
  });

  it("composes with roving: three behaviors, one container, no interference", () => {
    const root = renderRail([...NAMES]);
    const roving = createRovingFocus(root, { itemSelector: '[role="option"]', orientation: "vertical" });
    roving.refresh();
    bindSelection(root, { itemSelector: '[role="option"]' });

    const second = root.children[1] as HTMLElement;
    click(second);
    second.focus();
    second.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    expect(document.activeElement?.textContent).toBe("gamma");
    expect((root.children[1] as Element).getAttribute("aria-selected")).toBe("true");
    expect((root.children[2] as Element).getAttribute("aria-selected")).toBe("false");
  });
});
