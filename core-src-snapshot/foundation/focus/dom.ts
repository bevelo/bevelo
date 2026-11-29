// The two DOM edges the focus domain needs: reading candidates off a subtree,
// and telling a focused region when it has been entered or left. Both take the
// element they work on — the document comes from `element.ownerDocument` — so
// neither reaches for a global, and a caller can point them at an iframe or a
// shadow root's host.
//
// This is the whole adapter. Everything it reads it hands to the pure modules
// above, and it decides nothing itself: a second decision hidden in a DOM helper
// is the thing that makes a foundation module impossible to test.

import { FOCUS_OUTSIDE, nextFocusWithin, type FocusWithinEvent, type FocusWithinState } from "./announce";
import type { FocusCandidate } from "./candidates";

/**
 * The parts a browser can put focus on. Deliberately the same list a browser's
 * own tab order uses, minus `audio[controls]`/`video[controls]`, which no UI
 * here contains.
 */
const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button",
  "input:not([type='hidden'])",
  "select",
  "textarea",
  "iframe",
  "summary",
  "[contenteditable]:not([contenteditable='false'])",
  "[tabindex]",
].join(",");

/**
 * What `readFocusCandidates` may be told about the subtree it reads.
 * @experimental
 */
export interface ReadFocusOptions {
  /**
   * Whether a part counts as rendered.
   *
   * Defaults to the browser's `checkVisibility` where it exists, else the part's
   * own computed display and visibility — which misses a hidden ancestor, since
   * CSS computes an ancestor's `display: none` on the ancestor and not on the
   * child. A host that needs the exact answer passes this, and a test that needs
   * determinism passes this.
   */
  readonly visible?: (element: Element) => boolean;
  /**
   * The key a candidate carries. Defaults to the element's id, else its index in
   * the subtree — an index is enough because a caller acts on the result in the
   * same turn it asked.
   */
  readonly key?: (element: Element, index: number) => string;
}

/** The key a candidate gets when the caller names none. */
function defaultKey(element: Element, index: number): string {
  return element.id !== "" ? element.id : String(index);
}

/**
 * The tab index an element has, read the way a browser reads it.
 *
 * The attribute is preferred and anything else is inferred, rather than reading
 * the DOM's own `element.tabIndex`: that property answers -1 for a
 * contenteditable element in the jsdom these tests run in, and the adapter's
 * answer must not depend on which DOM implementation hosts it.
 */
function tabIndexOf(element: Element): number {
  const attribute = element.getAttribute("tabindex");
  if (attribute !== null) {
    const parsed = Number.parseInt(attribute, 10);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  // The selector matches only parts a browser can focus, and a focusable part
  // without a tabindex is a stop.
  return 0;
}

/** The radio group an input belongs to, when it is a radio with a name. */
function radioOf(element: Element): { readonly group: string; readonly checked: boolean } | undefined {
  if (element.localName !== "input") {
    return undefined;
  }
  if ((element.getAttribute("type") ?? "").toLowerCase() !== "radio") {
    return undefined;
  }
  const name = element.getAttribute("name");
  if (name === null || name === "") {
    return undefined;
  }
  return { group: name, checked: (element as { checked?: unknown }).checked === true };
}

/** Whether an element is not rendered, by the best answer its document offers. */
function isHidden(element: Element, document: Document): boolean {
  const check = (element as { checkVisibility?: (init?: { visibilityProperty?: boolean }) => boolean })
    .checkVisibility;
  if (typeof check === "function") {
    return !check.call(element, { visibilityProperty: true });
  }
  const style = document.defaultView?.getComputedStyle(element);
  return style !== undefined && (style.display === "none" || style.visibility === "hidden");
}

/**
 * The candidates inside a subtree, in document order, with the attributes that
 * decide the focus order: tabindex, disabled, hidden, inert, and a radio's
 * group.
 *
 * It returns candidates rather than tab stops because the two questions differ:
 * a trap needs the tab stops, a restore needs the focusables, and a caller that
 * has only one list ends up filtering a second time and getting it wrong.
 *
 * Two radios with the same name in two different forms are one group here and
 * two in a browser. Give them distinct names, or pass your own candidates: the
 * group is the caller's to scope, and guessing at `form` ownership would be a
 * second rule about the document hidden inside a reader.
 * @experimental
 */
export function readFocusCandidates(root: Element, options: ReadFocusOptions = {}): FocusCandidate[] {
  const document = root.ownerDocument;
  const keyOf = options.key ?? defaultKey;
  const visible = options.visible;
  const candidates: FocusCandidate[] = [];
  const elements = [...root.querySelectorAll(FOCUSABLE_SELECTOR)];
  for (const [index, element] of elements.entries()) {
    const radio = radioOf(element);
    const hidden = visible === undefined ? isHidden(element, document) : !visible(element);
    candidates.push({
      key: keyOf(element, index),
      tabIndex: tabIndexOf(element),
      ...(element.matches(":disabled") ? { disabled: true as const } : {}),
      ...(hidden ? { hidden: true as const } : {}),
      ...(element.closest("[inert]") === null ? {} : { inert: true as const }),
      ...(radio === undefined ? {} : { radioGroup: radio.group }),
      ...(radio?.checked === true ? { checked: true as const } : {}),
    });
  }
  return candidates;
}

/**
 * How a region announces its name when focus enters it.
 * @experimental
 */
export interface FocusWithinOptions {
  /** The region's accessible name, read when focus enters. */
  readonly label: () => string | undefined;
  /** The region's role, read at the same moment. */
  readonly role?: () => string | undefined;
  /** Receives the message to announce, already composed. */
  readonly announce: (message: string) => void;
}

/**
 * Announces a region's name when focus enters it, and stays silent when focus
 * moves between its own parts.
 *
 * The listeners are on the region and not on the document: an entry is a focus
 * event whose target is inside this root, and `focusin` bubbles, so no capture
 * listener is needed and a nested region can bind the same way.
 *
 * A focus `relatedTarget` is used when the browser reports one. When it is
 * absent the leave is resolved on a microtask by asking the document where focus
 * ended up: a synthetic event, and a browser that moved focus to the page, both
 * report nothing, and a `leave` a microtask early would make the next entry
 * inside the region announce its name a second time.
 * @experimental
 */
export function bindFocusWithin(root: Element, options: FocusWithinOptions): () => void {
  const document = root.ownerDocument;
  let state: FocusWithinState = FOCUS_OUTSIDE;

  const say = (event: FocusWithinEvent): void => {
    const next = nextFocusWithin(state, event);
    state = next.state;
    if (next.message !== undefined) {
      options.announce(next.message);
    }
  };

  // focusin and focusout are FocusEvents that Element's own event map does not
  // declare, so both listen as a plain EventListener. The listener is on the
  // region and focusin bubbles, so every event this handler sees targets the
  // region or a part inside it: that is the whole containment test, and it is
  // why no capture listener is needed.
  const onFocusIn: EventListener = () => {
    const role = options.role?.();
    say(
      state.inside
        ? { kind: "within" }
        : { kind: "enter", label: options.label(), ...(role === undefined ? {} : { role }) },
    );
  };

  const onFocusOut: EventListener = (event) => {
    const next = (event as FocusEvent).relatedTarget as Node | null;
    if (next !== null) {
      if (!root.contains(next)) {
        say({ kind: "leave" });
      }
      return;
    }
    queueMicrotask(() => {
      const active = document.activeElement;
      if (active === null || !root.contains(active)) {
        say({ kind: "leave" });
      }
    });
  };

  root.addEventListener("focusin", onFocusIn);
  root.addEventListener("focusout", onFocusOut);
  return () => {
    root.removeEventListener("focusin", onFocusIn);
    root.removeEventListener("focusout", onFocusOut);
  };
}
