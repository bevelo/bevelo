// Accessibility as a property of the rendered tree.
//
// checkAria reads the DOM the component actually produced and reports every
// problem in one pass. Reporting all of them matters: the failure a user pays
// for is the broken relationship, and fixing the defects one assertion failure
// at a time is the loop a test toolkit exists to remove.
//
// Role and name come from core (`accessibleRole`, `accessibleName`): the agent
// layer needs the same answers, and two copies would drift. They are re-exported
// here so a component test keeps one import.
//
// @stable — follows semver.

import { accessibleName, accessibleRole } from "@ui-kit/core";

// Re-exported: role and name are computed in core because the agent layer needs
// the same answers, and a checker that disagreed with the thing it checks would
// be worse than no checker.
export { accessibleName, accessibleRole };

/** Every attribute whose value is an ID reference (or a list of them). */
const REFERENCE_ATTRIBUTES = [
  "aria-activedescendant",
  "aria-controls",
  "aria-describedby",
  "aria-details",
  "aria-errormessage",
  "aria-flowto",
  "aria-labelledby",
  "aria-owns",
] as const;

/** An attribute value a test can assert: `null` and `false` mean "absent". */
export type AriaAttributeValue = string | boolean | null;

export type AriaProblemCode =
  | "duplicate-id"
  | "dangling-reference"
  | "empty-reference"
  | "hidden-focusable"
  | "tab-stop-count"
  | "missing-element"
  | "count-mismatch"
  | "role-mismatch"
  | "name-mismatch"
  | "attribute-mismatch";

/** One defect, with the element that owns it when there is one. */
export interface AriaProblem {
  readonly code: AriaProblemCode;
  readonly message: string;
  readonly element?: Element;
}

/** What checkAria checked and what it found. */
export interface AriaReport {
  readonly ok: boolean;
  readonly problems: readonly AriaProblem[];
}

/** One selector and the ARIA facts every match must satisfy. */
export interface AriaExpectation {
  /** Selector relative to the root passed to checkAria. */
  readonly selector: string;
  /** Accessible role every match must have (explicit or implicit). */
  readonly role?: string;
  /** Accessible name every match must have. */
  readonly name?: string;
  /** Attribute values every match must carry; `null` or `false` means absent. */
  readonly attrs?: Readonly<Record<string, AriaAttributeValue>>;
  /** Exact number of matches; omitted means "at least one". */
  readonly count?: number;
}

export interface AriaCheckOptions {
  /**
   * Selector for a group that uses a roving tabindex. Exactly one match must
   * carry `tabindex="0"`; zero means the group cannot be entered from the
   * keyboard, and more than one means the group adds extra tab stops.
   */
  readonly tabStop?: string;
}

/** Raised when checkAria finds any problem; carries the full report. */
export class AriaError extends Error {
  readonly report: AriaReport;

  constructor(report: AriaReport) {
    const listed = report.problems.map((problem) => `  - ${problem.message}`).join("\n");
    super(`checkAria found ${report.problems.length} problem(s):\n${listed}`);
    this.name = "AriaError";
    this.report = report;
  }
}

function problem(code: AriaProblemCode, message: string, element?: Element): AriaProblem {
  return element === undefined ? { code, message } : { code, message, element };
}

function describeElement(element: Element): string {
  const tag = element.tagName.toLowerCase();
  const id = element.getAttribute("id");
  const role = element.getAttribute("role");
  if (id !== null && id !== "") {
    return `<${tag} id="${id}">`;
  }
  if (role !== null && role !== "") {
    return `<${tag} role="${role}">`;
  }
  return `<${tag}>`;
}

/** The root itself plus every descendant, so a check on a component's root
 * element does not quietly skip the root. */
function elementsIn(root: ParentNode): Element[] {
  const found = [...root.querySelectorAll("*")];
  if (root instanceof Element) {
    found.unshift(root);
  }
  return found;
}

function matchesIn(root: ParentNode, selector: string): Element[] {
  const found = [...root.querySelectorAll(selector)];
  if (root instanceof Element && root.matches(selector)) {
    found.unshift(root);
  }
  return found;
}

/** Whitespace normalisation for accessible names: what a screen reader says,
 * not the exact text nodes that produced it. */
function normalizeName(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}

/**
 * Resolves an id inside the tree the element lives in.
 *
 * The document lookup alone fails for a detached fixture — a test can check the
 * markup before it is appended — so a detached root's own subtree is searched
 * too. A connected element uses getElementById, which is also the only way to
 * see an id in another component's tree.
 */
function elementById(element: Element, id: string): Element | undefined {
  const rootNode = element.getRootNode();
  if (rootNode instanceof Document) {
    return rootNode.getElementById(id) ?? undefined;
  }
  if (rootNode instanceof Element && rootNode.id === id) {
    return rootNode;
  }
  const scope = rootNode instanceof Element || rootNode instanceof DocumentFragment
    ? rootNode
    : undefined;
  if (scope === undefined) {
    return undefined;
  }
  for (const candidate of scope.querySelectorAll("[id]")) {
    if (candidate.id === id) {
      return candidate;
    }
  }
  return undefined;
}

/**
 * Whether a keyboard user can reach the element.
 *
 * `tabindex="-1"` is focusable by script but not reachable from the keyboard,
 * which is the population an aria-hidden audit protects; `inert` removes the
 * subtree from focus entirely, which is why the carousel can mark a slide
 * aria-hidden without tripping this check.
 */
function isKeyboardFocusable(element: Element): boolean {
  if (!(element instanceof HTMLElement)) {
    return false;
  }
  if (element.hasAttribute("disabled")) {
    return false;
  }
  if (element.closest("[inert]") !== null) {
    return false;
  }
  const tabindex = element.getAttribute("tabindex");
  if (tabindex !== null) {
    const value = Number(tabindex);
    return Number.isInteger(value) && value >= 0;
  }
  if (element.isContentEditable === true) {
    return true;
  }
  const tag = element.tagName.toLowerCase();
  if (tag === "a" || tag === "area") {
    return element.hasAttribute("href");
  }
  if (tag === "input") {
    return (element.getAttribute("type") ?? "text").toLowerCase() !== "hidden";
  }
  return tag === "button" || tag === "select" || tag === "textarea" || tag === "summary";
}

/**
 * Checks a rendered subtree against the ARIA contract and the caller's
 * expectations, and throws with every problem listed rather than the first.
 *
 * The invariants are always checked:
 * - ids inside the root are unique;
 * - every ID reference an ARIA attribute names resolves in the document;
 * - no keyboard-focusable element sits inside an aria-hidden subtree;
 * - when `options.tabStop` is given, exactly one of its matches is a tab stop.
 */
export function checkAria(
  root: ParentNode,
  expectations: readonly AriaExpectation[] = [],
  options: AriaCheckOptions = {},
): AriaReport {
  const problems: AriaProblem[] = [];
  const elements = elementsIn(root);

  const ids = new Map<string, Element>();
  for (const element of elements) {
    const id = element.getAttribute("id");
    if (id === null || id === "") {
      continue;
    }
    const first = ids.get(id);
    if (first !== undefined) {
      problems.push(
        problem(
          "duplicate-id",
          `duplicate id "${id}" on ${describeElement(first)} and ${describeElement(element)}`,
          element,
        ),
      );
      continue;
    }
    ids.set(id, element);
  }

  for (const element of elements) {
    for (const attribute of REFERENCE_ATTRIBUTES) {
      const value = element.getAttribute(attribute);
      if (value === null) {
        continue;
      }
      const tokens = value
        .trim()
        .split(/\s+/u)
        .filter((token) => token !== "");
      if (tokens.length === 0) {
        problems.push(
          problem(
            "empty-reference",
            `${describeElement(element)} has an empty ${attribute}`,
            element,
          ),
        );
        continue;
      }
      for (const token of tokens) {
        if (elementById(element, token) === undefined) {
          problems.push(
            problem(
              "dangling-reference",
              `${describeElement(element)} ${attribute}="${token}" does not resolve to an element`,
              element,
            ),
          );
        }
      }
    }
  }

  for (const element of elements) {
    if (!isKeyboardFocusable(element)) {
      continue;
    }
    if (element.getAttribute("aria-hidden") === "true") {
      problems.push(
        problem(
          "hidden-focusable",
          `${describeElement(element)} is focusable and marked aria-hidden`,
          element,
        ),
      );
      continue;
    }
    let ancestor = element.parentElement;
    while (ancestor !== null) {
      if (ancestor.getAttribute("aria-hidden") === "true") {
        problems.push(
          problem(
            "hidden-focusable",
            `${describeElement(element)} is focusable but ${describeElement(ancestor)} is aria-hidden`,
            element,
          ),
        );
        break;
      }
      if (ancestor === root) {
        break;
      }
      ancestor = ancestor.parentElement;
    }
  }

  if (options.tabStop !== undefined) {
    const group = matchesIn(root, options.tabStop);
    if (group.length === 0) {
      problems.push(
        problem("tab-stop-count", `tabStop selector "${options.tabStop}" matched no elements`),
      );
    } else {
      const stops = group.filter((element) => element.getAttribute("tabindex") === "0");
      if (stops.length !== 1) {
        problems.push(
          problem(
            "tab-stop-count",
            `expected exactly one roving tab stop among "${options.tabStop}", found ${stops.length}`,
          ),
        );
      }
    }
  }

  for (const expectation of expectations) {
    const matches = matchesIn(root, expectation.selector);
    if (matches.length === 0) {
      problems.push(
        problem("missing-element", `no element matches "${expectation.selector}"`),
      );
      continue;
    }
    if (expectation.count !== undefined && matches.length !== expectation.count) {
      problems.push(
        problem(
          "count-mismatch",
          `expected ${expectation.count} match(es) for "${expectation.selector}", found ${matches.length}`,
        ),
      );
    }
    for (const element of matches) {
      if (expectation.role !== undefined) {
        const actual = accessibleRole(element);
        if (actual !== expectation.role) {
          problems.push(
            problem(
              "role-mismatch",
              `${describeElement(element)} should have role "${expectation.role}", found "${actual ?? "none"}"`,
              element,
            ),
          );
        }
      }
      if (expectation.name !== undefined) {
        const actual = accessibleName(element);
        if (actual !== expectation.name) {
          problems.push(
            problem(
              "name-mismatch",
              `${describeElement(element)} should be named "${expectation.name}", found "${actual}"`,
              element,
            ),
          );
        }
      }
      for (const [attribute, expected] of Object.entries(expectation.attrs ?? {})) {
        const actual = element.getAttribute(attribute);
        if (expected === null || expected === false) {
          if (actual !== null) {
            problems.push(
              problem(
                "attribute-mismatch",
                `${describeElement(element)} should not have ${attribute} (found "${actual}")`,
                element,
              ),
            );
          }
          continue;
        }
        if (expected === true) {
          if (actual === null) {
            problems.push(
              problem(
                "attribute-mismatch",
                `${describeElement(element)} should have ${attribute}`,
                element,
              ),
            );
          }
          continue;
        }
        if (actual !== expected) {
          problems.push(
            problem(
              "attribute-mismatch",
              `${describeElement(element)} should have ${attribute}="${expected}", found "${actual ?? ""}"`,
              element,
            ),
          );
        }
      }
    }
  }

  const report: AriaReport = { ok: problems.length === 0, problems };
  if (!report.ok) {
    throw new AriaError(report);
  }
  return report;
}
