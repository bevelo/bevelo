// Parts: finding the elements a description marked, and hearing when they move.
//
// A component's view() tags the elements a host may compose against with
// `data-part`; the renderer stores the whole Description on each element it
// creates (see render.ts). This module is the read side of that contract:
// which elements carry a part name, scoped and matched the way a compound
// component needs, and when the set changed. It is deliberately DOM-shaped
// but policy-free — the same answers serve every adapter, which is what keeps
// a part surface generatable instead of hand-ported per framework.
//
// Three decisions shape it:
//
// 1. Portals are logical children. A panel rendered under the layer root is
//    not a DOM descendant of its owner, so a plain querySelectorAll would let
//    two instances of one overlay read each other's parts. Candidates under
//    the layer root are admitted only when their owner chain — portal owner
//    first, then DOM parent — reaches the query root.
// 2. Queries are live, never cached. Parts resolve at call time; a row added
//    by the next patch is found by the next query, which is the same rule the
//    attaching layer's `parts(role)` already keeps.
// 3. Watching is opt-in and batched. `watchParts` merges the renderer's patch
//    hook with a scoped MutationObserver and delivers at most once per
//    microtask, so a burst of patches is one notification.
//
// @stable — follows semver.

import type { Cleanup } from "./signal";
import { existingLayerRoot, portalOwnerOf } from "./platform";
import { descriptionOf, onPatch } from "./render";

export { bindPartProjection, descriptionOf } from "./render";
export type { PartProjection } from "./render";

/** How to pick elements out of a part name's match set. */
export interface PartQuery {
  /** The `data-part` value: "trigger", "option", "thumb". */
  readonly name: string;
  /**
   * Restrict to candidates inside the element marked `data-part=<scope>` —
   * one row's options, one item's parts. The scope element itself is found
   * by the same rules, so a scoped query works inside portals too.
   */
  readonly scope?: string;
  /**
   * Attribute-subset match for repeated parts: `{"data-value":"pro"}` picks
   * the option whose element carries that attribute.
   */
  readonly match?: Readonly<Record<string, string>>;
}

/** `root` may be an element, a document or a shadow root. */
export type PartRoot = Element | Document | ShadowRoot;

function isElement(node: PartRoot): node is Element {
  return (node as Node).nodeType === 1;
}

/** The shadow host above a rootless top, or null. */
function hostOf(node: Node): Element | null {
  if (typeof ShadowRoot === "undefined") {
    return null;
  }
  const root = node.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

/**
 * The element's logical parent: a portalled node answers with the element it
 * was rendered from (the DOM parent is the shared layer root and lies), every
 * other node answers with its DOM parent or shadow host.
 */
function logicalParent(element: Element): Element | null {
  return portalOwnerOf(element) ?? element.parentElement ?? hostOf(element);
}

/** Whether `ancestor` is on `element`'s logical ancestor chain, self included. */
function ownedBy(element: Element, ancestor: Element): boolean {
  let current: Element | null = element;
  while (current !== null) {
    if (current === ancestor) {
      return true;
    }
    current = logicalParent(current);
  }
  return false;
}

/** Every `[data-part]` candidate under `root`, root itself included when it is
 * an element, in document order — plus the portalled ones the root owns. */
function candidatesOf(root: PartRoot, name: string): Element[] {
  const found: Element[] = [];
  const matches = (element: Element): boolean =>
    element.getAttribute("data-part") === name;

  if (isElement(root) && matches(root)) {
    found.push(root);
  }
  for (const element of root.querySelectorAll("[data-part]")) {
    if (matches(element)) {
      found.push(element);
    }
  }

  // Portalled parts live under the layer root, outside root's subtree. They
  // belong to root's tree only through the owner chain render.ts recorded.
  // Only an element root can own a portal, so document and shadow-root queries
  // stay inside their own tree.
  const node = root as Node;
  const doc = node.nodeType === 9 ? (node as unknown as Document) : node.ownerDocument;
  const portals = doc === null ? undefined : existingLayerRoot(doc);
  if (portals !== undefined && isElement(root)) {
    for (const element of portals.querySelectorAll("[data-part]")) {
      if (matches(element) && ownedBy(element, root)) {
        found.push(element);
      }
    }
  }
  return found;
}

function withinScope(element: Element, scopes: readonly Element[]): boolean {
  return scopes.some((scope) => scope === element || scope.contains(element) || ownedBy(element, scope));
}

function matchesAttrs(element: Element, match: Readonly<Record<string, string>> | undefined): boolean {
  if (match === undefined) {
    return true;
  }
  return Object.entries(match).every(([name, value]) => element.getAttribute(name) === value);
}

function normalize(query: string | PartQuery): PartQuery {
  return typeof query === "string" ? { name: query } : query;
}

/**
 * All elements carrying `data-part=<name>` inside `root`, in document order.
 *
 * `scope` and `match` narrow the set; `index` is honored by `partElement`,
 * not here — a plural query answers with every match.
 *
 * Invariants:
 * - The root itself counts when it carries the marker.
 * - Portalled parts resolve through their owner, so two instances of one
 *   overlay cannot read each other's parts.
 * - Nothing is cached: the next call sees the next patch.
 */
export function partElements(root: PartRoot, query: string | PartQuery): Element[] {
  const { name, scope, match } = normalize(query);
  let found = candidatesOf(root, name);
  if (scope !== undefined) {
    const scopes = partElements(root, scope);
    found = found.filter((element) => withinScope(element, scopes));
  }
  if (match !== undefined) {
    found = found.filter((element) => matchesAttrs(element, match));
  }
  return found;
}

/**
 * The one element a query resolves to: the first match, or the `index`-th
 * (0-based, document order). Throws when the index is past the match count —
 * a host that asked for the third star of a two-star rating made a wiring
 * mistake, and silently answering the first would hide it.
 */
export function partElement(
  root: PartRoot,
  query: string | PartQuery & { readonly index?: number },
): Element | undefined {
  const { name, scope, match } = normalize(query);
  const index = typeof query === "string" ? 0 : (query.index ?? 0);
  let found = candidatesOf(root, name);
  if (scope !== undefined) {
    const scopes = partElements(root, scope);
    found = found.filter((element) => withinScope(element, scopes));
  }
  if (match !== undefined) {
    found = found.filter((element) => matchesAttrs(element, match));
  }
  const element = found[index];
  if (element === undefined && index > 0) {
    throw new Error(
      `partElements: "${name}" has ${found.length} match(es) under the root; index ${index} is out of range.`,
    );
  }
  return element;
}

/**
 * Calls `listener` after the part set under `root` may have changed, at most
 * once per microtask.
 *
 * Two producers feed it: the renderer's patch hook (a component re-render
 * inside or around `root`) and a MutationObserver scoped to `root` (host
 * markup the kit did not render, plus `data-part` attribute changes). Both
 * are installed only while the watch is live; the observer is the only cost,
 * and it watches childList plus `data-part` attributes, nothing else.
 */
export function watchParts(root: Element, listener: () => void): Cleanup {
  let scheduled = false;
  const notify = (): void => {
    if (scheduled) {
      return;
    }
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      listener();
    });
  };

  // Trees overlap when either contains the other: a patch to an ancestor
  // component can rewrite this subtree, and a patch to a descendant is this
  // subtree's business. `contains` answers true for the node itself.
  const stopPatch = onPatch((patched) => {
    if (patched.contains(root) || root.contains(patched)) {
      notify();
    }
  });

  const observer = new MutationObserver(notify);
  observer.observe(root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-part"],
  });

  return () => {
    stopPatch();
    observer.disconnect();
  };
}
