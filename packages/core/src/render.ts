// Rendering as a description, not as instructions.
//
// A component returns a plain description tree; this module turns one into
// DOM and patches a live tree when the next description arrives. Two
// decisions shape it:
//
// 1. Attributes are the contract. State reaches CSS through attributes
//    (`data-open`, `aria-expanded`), and the description only carries
//    attributes, text and listeners — no style objects, no className strings,
//    no component references. What a component renders is therefore readable
//    in one place and testable without a browser.
// 2. Patching is by identity, not by diffing heuristics. Children carry an
//    optional `key`; keyed children keep their DOM node across reorders, and
//    unkeyed children patch positionally. An element whose `tag` changes is
//    replaced, which is the only case that can lose focus, so it is explicit.
// 3. A description may name a `portal`. Such a root is created under the layer
//    root instead of under its natural parent, so it belongs to the overlay
//    stack instead of the box that clips it. It is still patched in place: this
//    module remembers the node each portalled description owns, because the
//    natural parent's childNodes no longer contains it. A portalled part is
//    outside the component's DOM subtree, so queries must go through the
//    element a `ref` or `mount` received, never through `root.querySelector`.
//
// @stable — follows semver.

import type { Cleanup } from "./signal";
import { layerRoot, registerPortal } from "./platform";

export type AttrValue = string | number | boolean | null | undefined;

export interface Description {
  /** Tag name. Changing it across patches replaces the element. */
  tag: string;
  /** Written as attributes. `false`, `null` and `undefined` remove. */
  attrs?: Record<string, AttrValue>;
  /** Listeners, replaced per type when the function identity changes. */
  on?: Record<string, (event: Event) => void>;
  /** Text and element children. Strings are text, never HTML. */
  children?: readonly Child[];
  /** Stable identity among siblings. */
  key?: string | number;
  /** Called with the element after it is created, and with null when removed. */
  ref?: ((element: Element | null) => void) | undefined;
  /**
   * Renders under the layer root instead of under the natural parent.
   *
   * Render an overlay this way when an ancestor clips it or a stacking context
   * traps it. The element leaves the component's subtree, so a host finds it
   * through the element handed to `mount` (or a `ref`), not through the
   * component root. A portalled root is placed by `create`; changing this flag
   * on a mounted root does not reparent it, because moving a host-owned element
   * is the host's decision, not a patch.
   */
  portal?: boolean;
}

export type Child = Description | string | number | null | undefined | false;

/** What a patch left behind, so a caller can see whether anything moved. */
export interface PatchReport {
  created: number;
  updated: number;
  removed: number;
  replaced: number;
}

const LISTENERS = Symbol("ui-kit.desc.listeners");
const DESCRIPTION = Symbol("ui-kit.desc.description");

export type PatchListener = (
  root: Element,
  description: Description,
  report: PatchReport,
) => void;

const patchListeners = new Set<PatchListener>();

/**
 * Subscribes to completed top-level patches.
 *
 * `update()` is the only entry point that fires: it is what a component's
 * effect calls once per view() re-run, so a listener hears one notification
 * per committed render, never one per descendant. `create()` does not fire —
 * initial DOM is covered by observers that fingerprint on attach, and a
 * create storm during mount would deliver the same information N times.
 * With no listeners subscribed the check costs one Set.size read.
 */
export function onPatch(listener: PatchListener): Cleanup {
  patchListeners.add(listener);
  return () => {
    patchListeners.delete(listener);
  };
}

/**
 * The description the renderer last patched onto this element — the part
 * contract: tag, attrs, listeners and fallback children, all four a part
 * needs. `undefined` for host markup the renderer never created, which is
 * how a caller tells kit DOM from document DOM.
 */
export function descriptionOf(element: Element): Description | undefined {
  return bound(element)[DESCRIPTION];
}

/** The node each portalled description owns. A portal is not in its natural
 * parent's childNodes, so patching recovers its node from the description that
 * produced it. A WeakMap because the next render replaces the description. */
const portalNodes = new WeakMap<Description, Element>();

interface Bound {
  [LISTENERS]: Map<string, (event: Event) => void>;
  [DESCRIPTION]: Description;
}

function bound(element: Element): Bound {
  return element as unknown as Bound;
}

function isElement(child: Child): child is Description {
  return typeof child === "object" && child !== null && "tag" in child;
}

function isPortalled(child: Child): child is Description {
  return isElement(child) && child.portal === true;
}

function textOf(child: Child): string | undefined {
  if (typeof child === "string") {
    return child;
  }
  if (typeof child === "number") {
    return String(child);
  }
  return undefined;
}

function applyAttrs(
  element: Element,
  previous: Record<string, AttrValue> | undefined,
  next: Record<string, AttrValue> | undefined,
): boolean {
  let changed = false;
  const before = previous ?? {};
  const after = next ?? {};
  for (const name of Object.keys(before)) {
    if (after[name] === undefined || after[name] === null || after[name] === false) {
      element.removeAttribute(name);
      changed = true;
    }
  }
  for (const [name, value] of Object.entries(after)) {
    if (value === undefined || value === null || value === false) {
      if (element.hasAttribute(name)) {
        element.removeAttribute(name);
        changed = true;
      }
      continue;
    }
    const text = value === true ? "" : String(value);
    if (element.getAttribute(name) !== text) {
      element.setAttribute(name, text);
      changed = true;
    }
  }
  return changed;
}

function applyListeners(
  element: Element,
  previous: Record<string, (event: Event) => void> | undefined,
  next: Record<string, (event: Event) => void> | undefined,
): void {
  const store = bound(element)[LISTENERS];
  const before = previous ?? {};
  const after = next ?? {};
  for (const type of Object.keys(before)) {
    const handler = store.get(type);
    if (handler && after[type] !== before[type]) {
      element.removeEventListener(type, handler);
      store.delete(type);
    }
  }
  for (const [type, handler] of Object.entries(after)) {
    if (store.get(type) === handler) {
      continue;
    }
    const existing = store.get(type);
    if (existing) {
      element.removeEventListener(type, existing);
    }
    element.addEventListener(type, handler);
    store.set(type, handler);
  }
}

/** The namespaces a description can name. `svg` is here because icons are
 * description data (`@ui-kit/icons`), so the description channel has to be able
 * to produce real SVG: `createElement` would put it in the HTML namespace and
 * nothing would paint. */
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const MATHML_NAMESPACE = "http://www.w3.org/1998/Math/MathML";

const SVG_ROOT = "svg";
const MATHML_ROOT = "math";

/** The namespace a child of `namespace` gets when it asks for `tag`. */
function namespaceFor(tag: string, namespace: string | null): string | null {
  const lower = tag.toLowerCase();
  if (namespace === SVG_NAMESPACE || namespace === MATHML_NAMESPACE) {
    // Inside an SVG subtree every child is SVG, including the ones whose names
    // also exist in HTML (`a`, `title`, `style`).
    return namespace;
  }
  if (lower === SVG_ROOT) {
    return SVG_NAMESPACE;
  }
  if (lower === MATHML_ROOT) {
    return MATHML_NAMESPACE;
  }
  return null;
}

/** Creates a namespaced element, or an HTML one when the namespace is null. */
function createElementFor(tag: string, namespace: string | null): Element {
  return namespace === null
    ? document.createElement(tag)
    : document.createElementNS(namespace, tag);
}

/** Builds a detached element from a description, in the namespace its tag (or
 * its parent's namespace) calls for. */
export function create(description: Description, parentNamespace?: string | null): HTMLElement {
  const namespace = namespaceFor(description.tag, parentNamespace ?? null);
  const element = createElementFor(description.tag, namespace);
  const record = bound(element);
  record[LISTENERS] = new Map();
  record[DESCRIPTION] = description;
  applyAttrs(element, undefined, description.attrs);
  applyListeners(element, undefined, description.on);
  if (description.portal === true) {
    // Appended before the children, so a portal nested inside a portal stacks
    // above the element that owns it rather than below.
    portalNodes.set(description, element);
    layerRoot(element.ownerDocument).append(element);
  }
  appendChildren(element, description.children);
  description.ref?.(element);
  return element as HTMLElement;
}

function appendChildren(element: Element, children: readonly Child[] | undefined): void {
  if (!children) {
    return;
  }
  for (const child of children) {
    const text = textOf(child);
    if (text !== undefined) {
      element.append(document.createTextNode(text));
      continue;
    }
    if (!isElement(child)) {
      continue;
    }
    const node = create(child, element.namespaceURI);
    if (child.portal === true) {
      // It is already under the layer root; appending it here as well would make
      // it a child of two trees. The owner record is what lets dismissal treat a
      // press inside it as a press inside this element.
      registerPortal(node, element);
      continue;
    }
    element.append(node);
  }
}

function detach(element: Element): void {
  const description = bound(element)[DESCRIPTION];
  detachPortals(description);
  description?.ref?.(null);
}

/** Removes the portalled descendants of a description that is leaving the DOM.
 * They live under the layer root, so removing their natural parent would leave
 * them on screen forever. */
function detachPortals(description: Description | undefined): void {
  const children = description?.children;
  if (!children) {
    return;
  }
  for (const child of children) {
    if (!isElement(child)) {
      continue;
    }
    if (child.portal === true) {
      removePortal(child);
      continue;
    }
    detachPortals(child);
  }
}

function removePortal(description: Description): void {
  const node = portalNodes.get(description);
  if (!node) {
    return;
  }
  portalNodes.delete(description);
  detachPortals(description);
  registerPortal(node, null);
  description.ref?.(null);
  node.remove();
}

function removeChild(node: ChildNode): void {
  if (node instanceof Element) {
    detach(node);
  }
  node.remove();
}

function keyOf(child: Child, index: number): string {
  if (isElement(child) && child.key !== undefined) {
    return `k:${child.key}`;
  }
  const text = textOf(child);
  if (text !== undefined) {
    return `t:${index}:${text}`;
  }
  return `i:${index}`;
}

function signatureOf(child: Child): string {
  if (isElement(child)) {
    return `e:${child.tag}`;
  }
  return "t";
}

/**
 * Patches the parent's children to match the next description.
 *
 * Keyed children keep their DOM nodes across a reorder: everything is patched
 * first, then the new order is established by moving nodes, so a node that
 * only moved is never recreated (and never loses focus). Unkeyed children
 * patch by position, which is the cheap common case. An element whose tag
 * changed, or text where an element was, is replaced.
 *
 * A portalled child owns a node that is not in the parent's childNodes, so its
 * slot is recovered from the portal map instead of from a DOM index. Tracking
 * the slot explicitly is what keeps text, elements, holes (null children) and
 * portals from shifting each other's positions.
 */
/**
 * Marks a DOM node the renderer did not create: host markup adopted into the
 * tree (a web part host element, content a slot borrowed). Reconciliation
 * must not count it — it owns no description slot, and letting it shift the
 * positional cursor would patch the wrong node.
 */
export const FOREIGN_NODE = "data-ui-kit-foreign";

function isForeignNode(node: ChildNode): boolean {
  return node instanceof Element && node.hasAttribute(FOREIGN_NODE);
}

/** The `index`-th child that is not foreign — the physical slot `index` means. */
function kitChildAt(parent: Element, index: number): ChildNode | null {
  let seen = 0;
  for (const child of parent.childNodes) {
    if (isForeignNode(child)) {
      continue;
    }
    if (seen === index) {
      return child;
    }
    seen += 1;
  }
  return null;
}

function patchChildren(
  parent: Element,
  previous: readonly Child[] | undefined,
  next: readonly Child[] | undefined,
  report: PatchReport,
): void {
  const before = previous ?? [];
  const after = next ?? [];
  const keyed =
    before.some((child) => isElement(child) && child.key !== undefined) ||
    after.some((child) => isElement(child) && child.key !== undefined);

  const nodes = [...parent.childNodes].filter(
    (node) => !isForeignNode(node),
  ) as ChildNode[];
  const slots: (ChildNode | null)[] = [];
  let cursor = 0;
  for (const child of before) {
    if (isElement(child)) {
      if (child.portal === true) {
        slots.push(portalNodes.get(child) ?? null);
      } else {
        slots.push(nodes[cursor] ?? null);
        cursor += 1;
      }
      continue;
    }
    if (textOf(child) !== undefined) {
      slots.push(nodes[cursor] ?? null);
      cursor += 1;
      continue;
    }
    slots.push(null);
  }

  // Positional patch: no keys, no length change, so nothing moves.
  if (!keyed && before.length === after.length) {
    let position = 0;
    for (let index = 0; index < after.length; index += 1) {
      const prior = before[index];
      const child = after[index];
      if (isPortalled(child)) {
        if (!isPortalled(prior)) {
          // The old node belonged to the parent and has to leave it; the portal
          // takes its place under the layer root.
          patchNode(parent, slots[index] ?? null, prior, null, report, position);
        }
        patchPortalChild(prior, child, parent, report);
        continue;
      }
      if (isPortalled(prior)) {
        removePortal(prior);
        patchNode(parent, null, null, child, report, position);
      } else {
        patchNode(parent, slots[index] ?? null, prior, child, report, position);
      }
      if (ownsNode(child)) {
        position += 1;
      }
    }
    return;
  }

  const pool = new Map<string, { node: ChildNode; previous: Child }>();
  before.forEach((child, index) => {
    const slot = slots[index];
    if (slot) {
      pool.set(keyOf(child, index), { node: slot, previous: child });
    }
  });

  const ordered: ChildNode[] = [];
  const portals: Element[] = [];
  after.forEach((child, index) => {
    const id = keyOf(child, index);
    const hit = pool.get(id);
    const matches =
      hit !== undefined &&
      signatureOf(hit.previous) === signatureOf(child) &&
      isPortalled(hit.previous) === isPortalled(child);
    if (hit && matches) {
      pool.delete(id);
      if (isPortalled(child)) {
        const node = patchPortalChild(hit.previous, child, parent, report);
        if (node) {
          portals.push(node);
        }
        return;
      }
      patchNode(parent, hit.node, hit.previous, child, report, ordered.length);
      ordered.push(hit.node);
      return;
    }
    if (isPortalled(child)) {
      const created = create(child, parent.namespaceURI);
      registerPortal(created, parent);
      report.created += 1;
      portals.push(created);
      return;
    }
    const node = childToNode(child, parent.namespaceURI);
    if (node) {
      report.created += 1;
      ordered.push(node);
    }
  });

  for (const { node, previous: prior } of pool.values()) {
    if (isPortalled(prior)) {
      removePortal(prior);
    } else {
      removeChild(node);
    }
    report.removed += 1;
  }

  placeOrdered(parent, ordered);

  // A reordered keyed list has to move its portals in the layer root too: the
  // parent's own childNodes never saw them, so the loop above cannot.
  if (portals.length > 1) {
    const root = layerRoot(parent.ownerDocument);
    for (let index = portals.length - 2; index >= 0; index -= 1) {
      const current = portals[index];
      const following = portals[index + 1];
      if (current && following && current.nextSibling !== following) {
        root.insertBefore(current, following);
      }
    }
  }
}

/**
 * Puts `ordered` in the parent, moving as few nodes as possible.
 *
 * The obvious loop — `childNodes[index] !== node && insertBefore(node, childNodes[index])` —
 * is what this replaced, and it is wrong in a way that costs real time: every insert changes
 * the parent's child list, so the index the next iteration compares against is already stale,
 * and the loop re-inserts the whole tail. Measured in Chrome, moving **one** row from the top
 * to the bottom of a 1,000-row list issued 999 `insertBefore` calls; reversing 5,000 rows took
 * 46ms against 2.4ms for 1,000, which is the quadratic shape.
 *
 * The fix is the standard one, and it is why this is its own function: the nodes already in
 * the right *relative* order never need to move, so find the longest increasing run of their
 * current positions and insert only the rest, right to left. Right to left matters because
 * each insert is anchored to a node already placed, and moving a node never disturbs the
 * position of anything to its left.
 *
 * Rejected alternatives, both tried: a snapshot of `childNodes` plus a diff (no gain), and a
 * `DocumentFragment` round trip (87ms for one move at 1,000 rows — rebuilding the list is
 * strictly worse than moving in it).
 */
function placeOrdered(parent: Element, ordered: readonly ChildNode[]): void {
  if (ordered.length === 0) {
    return;
  }
  // Where each ordered node sits among the parent's children right now. A node that is not a
  // child yet (freshly created) gets no entry and therefore always moves.
  const positions = new Map<ChildNode, number>();
  const length = parent.childNodes.length;
  for (let index = 0; index < length; index += 1) {
    const child = parent.childNodes[index];
    if (child) {
      positions.set(child, index);
    }
  }

  const stay = longestIncreasing(ordered, positions);

  let anchor: ChildNode | null = null;
  for (let index = ordered.length - 1; index >= 0; index -= 1) {
    const node = ordered[index];
    if (node === undefined) {
      continue;
    }
    if (stay.has(index)) {
      anchor = node;
      continue;
    }
    parent.insertBefore(node, anchor);
    anchor = node;
  }
}

/**
 * The longest strictly-increasing run of current positions among `ordered`, as indices
 * into it.
 *
 * `ordered` holds the nodes that should be the parent's children, so their current positions
 * are a permutation — plus absent entries for nodes new to this parent. The ones whose
 * positions increase are already in the right relative order and only the rest need moving.
 * Patience sorting: O(n log n) time, O(n) memory.
 */
function longestIncreasing(ordered: readonly ChildNode[], positions: Map<ChildNode, number>): Set<number> {
  const tails: number[] = [];
  const tailIndex: number[] = [];
  const previous = new Array<number>(ordered.length).fill(-1);

  for (let index = 0; index < ordered.length; index += 1) {
    const node = ordered[index];
    const position = node === undefined ? undefined : positions.get(node);
    if (position === undefined) {
      continue;
    }
    // First tail whose position is >= this one is the slot this node extends.
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if ((tails[middle] ?? 0) < position) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    previous[index] = low > 0 ? (tailIndex[low - 1] ?? -1) : -1;
    tails[low] = position;
    tailIndex[low] = index;
  }

  const stay = new Set<number>();
  let cursor = tailIndex.length === 0 ? -1 : (tailIndex[tailIndex.length - 1] ?? -1);
  while (cursor >= 0) {
    stay.add(cursor);
    cursor = previous[cursor] ?? -1;
  }
  return stay;
}

/** Whether a child owns a node in its parent's own DOM (a portal does not). */
function ownsNode(child: Child): boolean {
  if (isElement(child)) {
    return child.portal !== true;
  }
  return textOf(child) !== undefined;
}

/**
 * Patches a portalled child in place, or replaces it.
 *
 * The natural parent is passed so a node created here is registered as owned by
 * it: the layer root is a shared parent, and dismissal has to tell one
 * overlay's portals from another's.
 */
function patchPortalChild(
  previous: Child,
  next: Description,
  owner: Element,
  report: PatchReport,
): Element | undefined {
  const node = isPortalled(previous) ? portalNodes.get(previous) : undefined;
  if (node) {
    if (node.tagName.toLowerCase() === next.tag.toLowerCase()) {
      patchElement(node, previous, next, report);
      return node;
    }
    if (isPortalled(previous)) {
      removePortal(previous);
    }
    const replacement = create(next, owner.namespaceURI);
    registerPortal(replacement, owner);
    report.replaced += 1;
    return replacement;
  }
  const created = create(next, owner.namespaceURI);
  registerPortal(created, owner);
  report.created += 1;
  return created;
}

function childToNode(child: Child, parentNamespace: string | null): ChildNode | null {
  const text = textOf(child);
  if (text !== undefined) {
    return document.createTextNode(text);
  }
  if (isElement(child)) {
    return create(child, parentNamespace);
  }
  return null;
}

function patchNode(
  parent: Element,
  node: ChildNode | null,
  previous: Child,
  next: Child,
  report: PatchReport,
  index: number,
): void {
  const nextText = textOf(next);
  const previousText = textOf(previous);

  if (nextText !== undefined) {
    if (node instanceof Text) {
      if (previousText !== nextText) {
        node.data = nextText;
        report.updated += 1;
      }
      return;
    }
    const replacement = document.createTextNode(nextText);
    report.replaced += 1;
    if (node) {
      node.replaceWith(replacement);
    } else {
      parent.insertBefore(replacement, kitChildAt(parent, index));
    }
    return;
  }

  if (!isElement(next)) {
    if (node) {
      removeChild(node);
      report.removed += 1;
    }
    return;
  }

  if (!(node instanceof Element) || node.tagName.toLowerCase() !== next.tag.toLowerCase()) {
    const replacement = create(next, parent.namespaceURI);
    report.replaced += 1;
    if (node) {
      detachIfElement(node);
      node.replaceWith(replacement);
    } else {
      parent.insertBefore(replacement, kitChildAt(parent, index));
    }
    return;
  }

  patchElement(node, previous, next, report);
}

function detachIfElement(node: ChildNode): void {
  if (node instanceof Element) {
    detach(node);
  }
}

/** Patches one element to a new description of the same tag. */
export function patchElement(
  element: Element,
  previous: Child,
  next: Description,
  report: PatchReport,
): void {
  const before = isElement(previous) ? previous : undefined;
  if (applyAttrs(element, before?.attrs, next.attrs)) {
    report.updated += 1;
  }
  applyListeners(element, before?.on, next.on);
  patchChildren(element, before?.children, next.children, report);
  bound(element)[DESCRIPTION] = next;
  if (next.portal === true && element instanceof HTMLElement) {
    portalNodes.set(next, element);
  }
  if (before?.ref !== next.ref) {
    before?.ref?.(null);
    next.ref?.(element);
  }
}

/** Patches a live element to a new description. Returns what changed. */
export function update(element: Element, previous: Description, next: Description): PatchReport {
  const report: PatchReport = { created: 0, updated: 0, removed: 0, replaced: 0 };
  if (previous.tag.toLowerCase() !== next.tag.toLowerCase()) {
    const replacement = create(next, element.parentElement?.namespaceURI ?? null);
    detach(element);
    element.replaceWith(replacement);
    report.replaced += 1;
    return report;
  }
  patchElement(element, previous, next, report);
  if (patchListeners.size > 0) {
    for (const listener of patchListeners) {
      listener(element, next, report);
    }
  }
  return report;
}

// ---------------------------------------------------------------------------
// Part projection: a host-owned element borrowing a part's contract
// ---------------------------------------------------------------------------

/**
 * What `bindPartProjection` returns: the live projection plus the two verbs
 * a framework binding needs — re-sync now, and take everything back.
 */
export interface PartProjection {
  /** The description currently projected, `undefined` while no part resolves. */
  readonly description: Description | undefined;
  /** Re-resolves and re-projects immediately. */
  sync(): void;
  /** Removes every attribute and listener the projection wrote. */
  dispose(): void;
}

const liveAttr = (value: AttrValue | undefined): boolean =>
  value !== undefined && value !== null && value !== false;

/**
 * Projects a part's description onto an element the host owns.
 *
 * The composition contract, framework-free: the kit still renders the part
 * (its `data-part` element carries the description), and the host's own
 * element borrows exactly what a part is — the contract attributes
 * (`data-state`, `aria-*`, `role`) and the listeners. The host keeps the
 * tag and the children; the kit keeps the behaviour. Attribute writes are
 * diffed like the renderer's own patcher, and the host's pre-existing value
 * for a borrowed name is restored on dispose, so unmounting a part never
 * eats an attribute the host wrote first.
 *
 * `resolve` answers the description to project — typically
 * `descriptionOf(partElement(root, name))` — and `watch` wires the re-sync
 * trigger (`watchParts(root, sync)` covers kit patches and host markup
 * changes). The first sync runs before `watch` is installed, so a part that
 * already exists projects in the same tick the host element mounts.
 */
export function bindPartProjection(
  host: Element,
  options: {
    resolve: () => Description | undefined;
    watch?: ((sync: () => void) => Cleanup) | undefined;
  },
): PartProjection {
  // A host element never went through create(), so it has no listener store;
  // give it one. Its DESCRIPTION stays unset on purpose — descriptionOf must
  // keep answering "kit DOM or not" truthfully.
  const record = bound(host);
  record[LISTENERS] ??= new Map();

  let applied: Description | undefined;
  // name -> the host's value before the projection first touched it.
  const restore = new Map<string, { present: boolean; value: string | null }>();
  let stopWatch: Cleanup | undefined;

  const remember = (names: Iterable<string>): void => {
    for (const name of names) {
      if (!restore.has(name)) {
        restore.set(name, { present: host.hasAttribute(name), value: host.getAttribute(name) });
      }
    }
  };

  const sync = (): void => {
    const next = options.resolve();
    if (next === applied) {
      return;
    }
    const before = applied?.attrs;
    const after = next?.attrs;
    const touched = new Set<string>();
    for (const name of Object.keys(before ?? {})) {
      if (liveAttr(before?.[name]) || liveAttr(after?.[name])) {
        touched.add(name);
      }
    }
    for (const [name, value] of Object.entries(after ?? {})) {
      if (liveAttr(value) || liveAttr(before?.[name])) {
        touched.add(name);
      }
    }
    remember(touched);
    applyAttrs(host, before, after);
    applyListeners(host, applied?.on, next?.on);
    applied = next;
  };

  sync();
  stopWatch = options.watch?.(sync);

  return {
    get description() {
      return applied;
    },
    sync,
    dispose() {
      stopWatch?.();
      stopWatch = undefined;
      applyListeners(host, applied?.on, undefined);
      for (const [name, original] of restore) {
        if (original.present) {
          host.setAttribute(name, original.value ?? "");
        } else {
          host.removeAttribute(name);
        }
      }
      restore.clear();
      applied = undefined;
    },
  };
}
