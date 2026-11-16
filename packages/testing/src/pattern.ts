// APG keyboard sequences, as data.
//
// A pattern test is a list of keys and what should be true after each one. The
// runner dispatches the keydown to whatever is focused, settles the render, and
// asserts; the first step that disagrees throws with its number, so a failure
// names the key that broke instead of a DOM diff.
//
// @stable — follows semver.

import { flush as flushEffects } from "@ui-kit/core";
import { accessibleName, accessibleRole } from "./aria";
import type { AriaAttributeValue } from "./aria";

/** What should be true of the focused element after a key. */
export interface PatternExpectation {
  /** Accessible role of the element that should have focus. */
  readonly role?: string;
  /** Accessible name of that element. */
  readonly name?: string;
  /** Semantic aria-selected: `false` passes when the attribute is absent. */
  readonly selected?: boolean;
  /** Semantic aria-expanded: `false` passes when the attribute is absent. */
  readonly expanded?: boolean;
  /** Semantic aria-checked; `"mixed"` requires the literal mixed state. */
  readonly checked?: boolean | "mixed";
  /** Semantic aria-pressed: `false` passes when the attribute is absent. */
  readonly pressed?: boolean | "mixed";
  /** Native `disabled` or aria-disabled="true". */
  readonly disabled?: boolean;
  /** Exact attribute values; `null` or `false` means absent. */
  readonly attrs?: Readonly<Record<string, AriaAttributeValue>>;
  /** Normalised text content. */
  readonly text?: string;
  /**
   * The row named by `aria-activedescendant` on the focused element.
   *
   * A listbox, combobox, menu or grid keeps DOM focus on one element and moves
   * a virtual "active" row instead; every APG sequence for those patterns is
   * about which row that is, so the runner has to be able to ask. The id must
   * resolve: a dangling `aria-activedescendant` fails here rather than passing
   * because nothing was checked.
   */
  readonly activeDescendant?: {
    readonly role?: string;
    readonly name?: string;
    readonly text?: string;
  };
}

/** One key press and the expectation that follows it. */
export interface PatternStep {
  /** KeyboardEvent.key, e.g. "ArrowDown", "Enter", " " (Space). */
  readonly key: string;
  /** Extra KeyboardEventInit fields (shiftKey, ctrlKey, metaKey, altKey, repeat). */
  readonly init?: Omit<KeyboardEventInit, "key">;
  /** Element to dispatch to. Defaults to the focused element. */
  readonly target?: Element | string;
  /** Assertions about the element focused after the key. */
  readonly expect?: PatternExpectation;
}

/** What a successful sequence ran. */
export interface PatternReport {
  readonly steps: number;
  readonly keys: readonly string[];
}

/** Raised at the first step whose expectation or focus precondition fails. */
export class PatternError extends Error {
  /** 1-based number of the failing step. */
  readonly step: number;
  readonly key: string;

  constructor(step: number, key: string, detail: string) {
    super(`checkPattern failed at step ${step} (key "${key}"): ${detail}`);
    this.name = "PatternError";
    this.step = step;
    this.key = key;
  }
}

function normalizeText(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}

function describeElement(element: Element): string {
  const tag = element.tagName.toLowerCase();
  const role = element.getAttribute("role");
  return role === null ? `<${tag}>` : `<${tag} role="${role}">`;
}

function booleanMismatch(
  element: Element,
  attribute: string,
  expected: boolean,
  /** Values that also count as "on" (e.g. mixed for checked). */
  onValues: readonly string[] = ["true"],
): string | undefined {
  const actual = element.getAttribute(attribute);
  const isOn = actual !== null && onValues.includes(actual);
  if (isOn === expected) {
    return undefined;
  }
  return expected
    ? `expected ${describeElement(element)} to have ${attribute}, found "${actual ?? "absent"}"`
    : `expected ${describeElement(element)} not to have ${attribute}, found "${actual ?? "absent"}"`;
}

function checkExpectation(expectation: PatternExpectation): string | undefined {
  const focused = document.activeElement;
  if (!(focused instanceof HTMLElement)) {
    return "expected an element to be focused, found none";
  }
  if (expectation.role !== undefined) {
    const actual = accessibleRole(focused);
    if (actual !== expectation.role) {
      return `expected focused element to have role "${expectation.role}", found ${describeElement(
        focused,
      )} with role "${actual ?? "none"}"`;
    }
  }
  if (expectation.name !== undefined) {
    const actual = accessibleName(focused);
    if (actual !== expectation.name) {
      return `expected focused element to be named "${expectation.name}", found "${actual}"`;
    }
  }
  if (expectation.selected !== undefined) {
    const mismatch = booleanMismatch(focused, "aria-selected", expectation.selected);
    if (mismatch !== undefined) {
      return mismatch;
    }
  }
  if (expectation.expanded !== undefined) {
    const mismatch = booleanMismatch(focused, "aria-expanded", expectation.expanded);
    if (mismatch !== undefined) {
      return mismatch;
    }
  }
  if (expectation.checked !== undefined) {
    if (expectation.checked === "mixed") {
      if (focused.getAttribute("aria-checked") !== "mixed") {
        return `expected focused element to be aria-checked="mixed", found "${
          focused.getAttribute("aria-checked") ?? "absent"
        }"`;
      }
    } else {
      const mismatch = booleanMismatch(focused, "aria-checked", expectation.checked);
      if (mismatch !== undefined) {
        return mismatch;
      }
    }
  }
  if (expectation.pressed !== undefined) {
    if (expectation.pressed === "mixed") {
      if (focused.getAttribute("aria-pressed") !== "mixed") {
        return `expected focused element to be aria-pressed="mixed", found "${
          focused.getAttribute("aria-pressed") ?? "absent"
        }"`;
      }
    } else {
      const mismatch = booleanMismatch(focused, "aria-pressed", expectation.pressed);
      if (mismatch !== undefined) {
        return mismatch;
      }
    }
  }
  if (expectation.disabled !== undefined) {
    const disabled =
      focused.hasAttribute("disabled") || focused.getAttribute("aria-disabled") === "true";
    if (disabled !== expectation.disabled) {
      return `expected focused element to be ${expectation.disabled ? "" : "not "}disabled`;
    }
  }
  if (expectation.text !== undefined) {
    const actual = normalizeText(focused.textContent ?? "");
    const expected = normalizeText(expectation.text);
    if (actual !== expected) {
      return `expected focused element text "${expected}", found "${actual}"`;
    }
  }
  for (const [attribute, expected] of Object.entries(expectation.attrs ?? {})) {
    const actual = focused.getAttribute(attribute);
    if (expected === null || expected === false) {
      if (actual !== null) {
        return `expected focused element to lack ${attribute}, found "${actual}"`;
      }
      continue;
    }
    if (expected === true) {
      if (actual === null) {
        return `expected focused element to have ${attribute}`;
      }
      continue;
    }
    if (actual !== expected) {
      return `expected focused element to have ${attribute}="${expected}", found "${
        actual ?? "absent"
      }"`;
    }
  }
  if (expectation.activeDescendant !== undefined) {
    const id = focused.getAttribute("aria-activedescendant");
    if (id === null || id === "") {
      return "expected the focused element to name an aria-activedescendant, found none";
    }
    const active = focused.ownerDocument.getElementById(id);
    if (active === null) {
      return `aria-activedescendant="${id}" does not resolve to an element`;
    }
    const row = expectation.activeDescendant;
    if (row.role !== undefined) {
      const actual = accessibleRole(active);
      if (actual !== row.role) {
        return `expected the active row to have role "${row.role}", found "${actual ?? "none"}"`;
      }
    }
    if (row.name !== undefined) {
      const actual = accessibleName(active);
      if (actual !== normalizeText(row.name)) {
        return `expected the active row to be named "${row.name}", found "${actual}"`;
      }
    }
    if (row.text !== undefined) {
      const actual = normalizeText(active.textContent ?? "");
      const expected = normalizeText(row.text);
      if (actual !== expected) {
        return `expected the active row text "${expected}", found "${actual}"`;
      }
    }
  }
  return undefined;
}

function isWithin(root: ParentNode, element: Element): boolean {
  return root instanceof Element ? root === element || root.contains(element) : true;
}

/**
 * Runs an APG keyboard sequence against a rendered subtree.
 *
 * Each step dispatches keydown to the focused element (or `step.target`),
 * settles the render, then checks `step.expect` against the element that ends
 * up focused. A missing focus is a precondition failure, not a silent pass:
 * dispatching a key to the body would test nothing.
 */
export function checkPattern(root: ParentNode, steps: readonly PatternStep[]): PatternReport {
  const keys: string[] = [];

  for (const [index, step] of steps.entries()) {
    const stepNumber = index + 1;
    keys.push(step.key);

    const target = step.target !== undefined ? step.target : document.activeElement;
    const element =
      target instanceof Element
        ? target
        : typeof target === "string"
          ? root instanceof Element && root.matches(target)
            ? root
            : root.querySelector(target)
          : null;
    const focusedByDefault = step.target === undefined;
    if (
      !(element instanceof Element) ||
      (focusedByDefault && (element === document.body || element === document.documentElement))
    ) {
      const detail =
        typeof target === "string"
          ? `no element matches "${target}"`
          : "nothing is focused; focus an element or pass target";
      throw new PatternError(stepNumber, step.key, detail);
    }
    if (!isWithin(root, element)) {
      throw new PatternError(
        stepNumber,
        step.key,
        `"${describeElement(element)}" is outside the root passed to checkPattern`,
      );
    }

    const event = new KeyboardEvent("keydown", {
      ...(step.init ?? {}),
      key: step.key,
      bubbles: true,
      cancelable: true,
      composed: true,
    });
    element.dispatchEvent(event);
    flushEffects();

    if (step.expect !== undefined) {
      const detail = checkExpectation(step.expect);
      if (detail !== undefined) {
        throw new PatternError(stepNumber, step.key, detail);
      }
    }
  }

  return { steps: steps.length, keys };
}
