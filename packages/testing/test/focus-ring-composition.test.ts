// Seventeenth composition proof: custom controls draw focus rings from input
// modality without pretending pointer focus was keyboard focus.

import { bindFocusRing } from "@bevelo/core";
import type { InputModality } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

const cleanups: Array<() => void> = [];

function modalitySource(initial: InputModality = "none") {
  let current = initial;
  const listeners = new Set<(modality: InputModality) => void>();
  return {
    get current() { return current; },
    set(next: InputModality) {
      current = next;
      for (const listener of listeners) listener(next);
    },
    subscribe(listener: (modality: InputModality) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() { listeners.clear(); },
  };
}

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  document.body.innerHTML = "";
});

describe("focus-ring composition", () => {
  it("keyboard modality rings a button and blur removes the attribute", () => {
    const modality = modalitySource("keyboard");
    const button = document.createElement("button");
    document.body.append(button);
    cleanups.push(bindFocusRing(document, { modality }).dispose);
    button.focus();
    expect(button.hasAttribute("data-focus-ring")).toBe(true);
    button.blur();
    expect(button.hasAttribute("data-focus-ring")).toBe(false);
  });

  it("pointer modality does not ring a button, but still rings text entry", () => {
    const modality = modalitySource("pointer");
    const button = document.createElement("button");
    const input = document.createElement("input");
    document.body.append(button, input);
    cleanups.push(bindFocusRing(document, { modality }).dispose);
    button.focus();
    expect(button.hasAttribute("data-focus-ring")).toBe(false);
    input.focus();
    expect(input.hasAttribute("data-focus-ring")).toBe(true);
  });

  it("a modality change while focus stays put re-evaluates the same target", () => {
    const modality = modalitySource("pointer");
    const button = document.createElement("button");
    document.body.append(button);
    cleanups.push(bindFocusRing(document, { modality }).dispose);
    button.focus();
    expect(button.hasAttribute("data-focus-ring")).toBe(false);
    modality.set("keyboard");
    expect(button.hasAttribute("data-focus-ring")).toBe(true);
  });

  it("explicit policy can force or suppress the heuristic", () => {
    const modality = modalitySource("pointer");
    const button = document.createElement("button");
    button.dataset["policy"] = "always";
    document.body.append(button);
    cleanups.push(bindFocusRing(document, {
      modality,
      policyFor: (element) => element.dataset["policy"] === "always" ? "always" : undefined,
    }).dispose);
    button.focus();
    expect(button.hasAttribute("data-focus-ring")).toBe(true);
  });
});
