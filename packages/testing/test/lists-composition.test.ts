// Third composition proof: the channel rail gains typing-to-navigate by adding
// bindTypeahead next to createRovingFocus. The two behaviors never share state —
// focus is the integration point — and the result passes both the roving APG
// contract and the typing contract.

import { bindTypeahead, createRovingFocus } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { checkPattern } from "../src/pattern";
import { rovingSteps } from "../src/patterns";

function renderRail(names: readonly string[]): HTMLElement {
  const root = document.createElement("div");
  root.setAttribute("role", "listbox");
  for (const name of names) {
    const item = document.createElement("div");
    item.setAttribute("role", "option");
    item.textContent = name;
    root.append(item);
  }
  document.body.append(root);
  return root;
}

function key(target: Element, keyName: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true }));
}

afterEach(() => {
  document.body.innerHTML = "";
});

const NAMES = ["alpha", "beta", "gamma", "delta"] as const;

describe("lists composition: roving + typeahead", () => {
  it("typing a letter lands focus on the matching row", () => {
    const root = renderRail([...NAMES]);
    const roving = createRovingFocus(root, { itemSelector: '[role="option"]', orientation: "vertical" });
    roving.refresh();
    bindTypeahead(root, { itemSelector: '[role="option"]' });

    const first = root.firstElementChild as HTMLElement;
    first.focus();
    key(first, "d");
    expect(document.activeElement?.textContent).toBe("delta");
    key(document.activeElement as Element, "g");
    expect(document.activeElement?.textContent).toBe("gamma");
  });

  it("the typeahead move is a roving move: arrows carry on from where typing landed", () => {
    const root = renderRail([...NAMES]);
    const roving = createRovingFocus(root, { itemSelector: '[role="option"]', orientation: "vertical" });
    roving.refresh();
    bindTypeahead(root, { itemSelector: '[role="option"]' });

    const first = root.firstElementChild as HTMLElement;
    first.focus();
    key(first, "d");
    // After typing to delta, ArrowUp moves to gamma — the roving engine's tab
    // stop followed the focus the typeahead binding placed, with no shared state.
    key(document.activeElement as Element, "ArrowUp");
    expect(document.activeElement?.textContent).toBe("gamma");
  });

  it("exactly one tab stop survives the composition", () => {
    const root = renderRail([...NAMES]);
    const roving = createRovingFocus(root, { itemSelector: '[role="option"]', orientation: "vertical" });
    roving.refresh();
    bindTypeahead(root, { itemSelector: '[role="option"]' });
    const first = root.firstElementChild as HTMLElement;
    first.focus();
    key(first, "b");
    const stops = [...root.querySelectorAll("[role='option']")].filter(
      (item) => item.getAttribute("tabindex") === "0",
    );
    expect(stops).toHaveLength(1);
    expect(stops[0]?.textContent).toBe("beta");
  });

  it("a key matching nothing is not consumed", () => {
    const root = renderRail([...NAMES]);
    const roving = createRovingFocus(root, { itemSelector: '[role="option"]', orientation: "vertical" });
    roving.refresh();
    bindTypeahead(root, { itemSelector: '[role="option"]' });
    const first = root.firstElementChild as HTMLElement;
    first.focus();
    const event = new KeyboardEvent("keydown", { key: "z", bubbles: true, cancelable: true });
    first.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement?.textContent).toBe("alpha");
  });

  it("the roving APG contract still holds with typeahead attached", () => {
    const root = renderRail([...NAMES]);
    const roving = createRovingFocus(root, { itemSelector: '[role="option"]', orientation: "vertical" });
    roving.refresh();
    bindTypeahead(root, { itemSelector: '[role="option"]' });
    (root.firstElementChild as HTMLElement).focus();
    checkPattern(
      root,
      rovingSteps(
        { items: NAMES, role: "option", orientation: "vertical" },
        { wraps: false },
      ),
    );
  });

  it("modifier keys and multi-char keys are not typing", () => {
    const root = renderRail([...NAMES]);
    bindTypeahead(root, { itemSelector: '[role="option"]' });
    const first = root.firstElementChild as HTMLElement;
    first.focus();
    for (const keyName of ["Enter", "ArrowDown", "a"]) {
      if (keyName === "a") continue;
      const event = new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true });
      first.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    const ctrlA = new KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true, cancelable: true });
    first.dispatchEvent(ctrlA);
    expect(ctrlA.defaultPrevented).toBe(false);
  });
});
