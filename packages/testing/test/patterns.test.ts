// Tests for the APG pattern prescriptions against fabricated widgets.
import { afterEach, describe, expect, it } from "vite-plus/test";
import { checkPattern, PatternError } from "../src/pattern";
import { listboxSteps, rovingSteps, tabsSteps } from "../src/patterns";

interface WidgetOptions {
  readonly wraps?: boolean;
  readonly horizontal?: boolean;
  readonly role?: string;
  readonly selectsOnMove?: boolean;
}

/** A fabricated roving-focus group with honest clamp/wrap behavior. */
function renderGroup(values: readonly string[], options: WidgetOptions = {}): HTMLElement {
  const role = options.role ?? "option";
  const element = document.createElement("div");
  let index = 0;
  const render = (): void => {
    element.innerHTML = "";
    for (const [position, value] of values.entries()) {
      const item = document.createElement("div");
      item.setAttribute("role", role);
      item.setAttribute("tabindex", position === index ? "0" : "-1");
      if (options.selectsOnMove === true) {
        item.setAttribute("aria-selected", position === index ? "true" : "false");
      }
      item.textContent = value;
      element.append(item);
    }
  };
  element.addEventListener("keydown", (event) => {
    const horizontal = options.horizontal === true;
    const forward = horizontal ? "ArrowRight" : "ArrowDown";
    const backward = horizontal ? "ArrowLeft" : "ArrowUp";
    const max = values.length - 1;
    if (event.key === forward) {
      index = options.wraps === true && index === max ? 0 : Math.min(max, index + 1);
    } else if (event.key === backward) {
      index = options.wraps === true && index === 0 ? max : Math.max(0, index - 1);
    } else if (event.key === "Home") {
      index = 0;
    } else if (event.key === "End") {
      index = max;
    } else {
      return;
    }
    event.preventDefault();
    render();
    (element.children[index] as HTMLElement).focus();
  });
  render();
  document.body.append(element);
  return element;
}

const NAMES = ["alpha", "beta", "gamma", "delta"] as const;

afterEach(() => {
  document.body.innerHTML = "";
});

describe("rovingSteps", () => {
  it("passes a clamped vertical group", () => {
    const root = renderGroup([...NAMES]);
    (root.firstElementChild as HTMLElement).focus();
    checkPattern(root, rovingSteps({ items: NAMES, role: "option" }, { wraps: false }));
  });

  it("passes a wrapping group with wraps enabled", () => {
    const root = renderGroup([...NAMES], { wraps: true });
    (root.firstElementChild as HTMLElement).focus();
    checkPattern(root, rovingSteps({ items: NAMES, role: "option" }, { wraps: true }));
  });

  it("fails a wrapping group tested as clamped", () => {
    const root = renderGroup([...NAMES], { wraps: true });
    (root.firstElementChild as HTMLElement).focus();
    expect(() => checkPattern(root, rovingSteps({ items: NAMES, role: "option" }, { wraps: false }))).toThrowError(
      PatternError,
    );
  });

  it("uses horizontal arrows for horizontal groups", () => {
    const root = renderGroup([...NAMES], { horizontal: true, role: "tab" });
    (root.firstElementChild as HTMLElement).focus();
    checkPattern(root, rovingSteps({ items: NAMES, role: "tab", orientation: "horizontal" }, { wraps: false }));
  });

  it("refuses fewer than three items", () => {
    expect(() => rovingSteps({ items: ["a", "b"], role: "option" }, { wraps: false })).toThrowError(/three items/);
  });

  it("fails when the widget ignores Home/End", () => {
    const root = renderGroup([...NAMES]);
    root.addEventListener("keydown", (event) => {
      if (event.key === "Home" || event.key === "End") {
        event.stopImmediatePropagation();
      }
    }, true);
    (root.firstElementChild as HTMLElement).focus();
    expect(() => checkPattern(root, rovingSteps({ items: NAMES, role: "option" }, { wraps: false }))).toThrowError(
      PatternError,
    );
  });
});

describe("listboxSteps", () => {
  it("asserts selection follows focus in a single-select listbox", () => {
    const root = renderGroup([...NAMES], { selectsOnMove: true });
    (root.firstElementChild as HTMLElement).focus();
    checkPattern(root, listboxSteps({ items: NAMES }, { wraps: false }));
  });

  it("fails a listbox that moves focus without selecting", () => {
    const root = renderGroup([...NAMES], { selectsOnMove: false });
    (root.firstElementChild as HTMLElement).focus();
    expect(() => checkPattern(root, listboxSteps({ items: NAMES }, { wraps: false }))).toThrowError(PatternError);
  });
});

describe("tabsSteps", () => {
  it("manual activation asserts focus only", () => {
    const root = renderGroup([...NAMES], { horizontal: true, role: "tab" });
    (root.firstElementChild as HTMLElement).focus();
    checkPattern(root, tabsSteps({ items: NAMES }, { wraps: false }));
  });

  it("automatic activation asserts selection on movement", () => {
    const root = renderGroup([...NAMES], { horizontal: true, role: "tab", selectsOnMove: true });
    (root.firstElementChild as HTMLElement).focus();
    checkPattern(root, tabsSteps({ items: NAMES }, { automatic: true, wraps: false }));
  });

  it("automatic mode fails a manual-activation tablist", () => {
    const root = renderGroup([...NAMES], { horizontal: true, role: "tab" });
    (root.firstElementChild as HTMLElement).focus();
    expect(() => checkPattern(root, tabsSteps({ items: NAMES }, { automatic: true, wraps: false }))).toThrowError(
      PatternError,
    );
  });
});
