// The strict element renderer: turns the description channel into live DOM
// and, for SSR, into an HTML string. One composition feeds both — the client
// patches the host's light DOM in place, the server serializes the same tree.
//
// Patching is positional with keyed reuse: a child whose `key` matches an
// existing node keeps its node (and its focus and its transition state), a
// child without a key is matched by position. Attributes the renderer wrote
// are tracked per node so a later tree can retract them; host-written
// attributes are never touched. Listeners live behind one invoker per node,
// so a re-render replaces behavior without re-attaching.
//
// The tree types are public composition contracts; the patching implementation
// is internal.

import type { AttrValue, Child } from "@bevelo/core";

export interface Rendered {
  readonly node: HTMLElement | Text;
  key: string | undefined;
  tag: string | undefined;
  ownedAttrs: Set<string>;
  listeners: Record<string, ((event: Event) => void) | undefined>;
  invoker: ((event: Event) => void) | undefined;
  attached: Map<string, (event: Event) => void>;
  ref: ((el: HTMLElement | null) => void) | undefined;
  children: Rendered[];
}

/** One element in a strict composition tree. Attributes are scalar DOM values; listeners live in `on`. */
export interface StrictElementDescription {
  tag: string;
  attrs?: Record<string, AttrValue>;
  on?: Record<string, (event: Event) => void>;
  children?: readonly StrictTreeChild[];
  key?: string | number;
  ref?: (el: HTMLElement | null) => void;
  portal?: boolean;
}

/** A part-backed strict description. Part construction always carries an attribute map. */
export interface StrictPartDescription extends StrictElementDescription {
  attrs: Record<string, AttrValue>;
}

/** A child the strict renderer can place: a kernel description, a live DOM node, or a strict element description. */
export type StrictTreeChild = Child | Node | StrictElementDescription;

function isText(child: unknown): child is string | number {
  return typeof child === "string" || typeof child === "number";
}

function isLiveNode(child: unknown): child is Node {
  return typeof Node !== "undefined" && child instanceof Node;
}

function isElementDescription(child: unknown): child is StrictElementDescription {
  return (
    child !== null &&
    child !== undefined &&
    (child as unknown) !== false &&
    !isText(child) &&
    !isLiveNode(child) &&
    typeof child === "object" &&
    typeof (child as StrictElementDescription).tag === "string"
  );
}

function keyOf(child: unknown): string | undefined {
  if (isLiveNode(child)) return undefined;
  if (!isElementDescription(child)) return undefined;
  const explicit = child.key;
  if (explicit !== undefined && explicit !== null) return String(explicit);
  const keyed = child.attrs?.["data-key"] ?? child.attrs?.["data-value"] ?? child.attrs?.["data-id"] ?? child.attrs?.["data-index"];
  if (keyed !== undefined && keyed !== null && keyed !== "") return String(keyed);
  return undefined;
}

function syncAttrs(rendered: Rendered, attrs: Record<string, unknown>): void {
  const node = rendered.node as HTMLElement;
  if (rendered.ownedAttrs.size > 0) {
    for (const key of rendered.ownedAttrs) {
      if (!(key in attrs) || attrs[key] === undefined || attrs[key] === false || attrs[key] === null) {
        node.removeAttribute(key);
        rendered.ownedAttrs.delete(key);
      }
    }
  }
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === false || value === null) continue;
    const text = value === true ? "" : String(value);
    if (node.getAttribute(key) !== text) node.setAttribute(key, text);
    rendered.ownedAttrs.add(key);
  }
}

function syncListeners(rendered: Rendered, on: Record<string, (event: Event) => void>): void {
  const node = rendered.node as HTMLElement;
  for (const name of Object.keys(rendered.listeners)) {
    if (!(name in on)) {
      const attached = rendered.attached.get(name);
      if (attached !== undefined) {
        node.removeEventListener(name, attached);
        rendered.attached.delete(name);
      }
      delete rendered.listeners[name];
    }
  }
  for (const [name, listener] of Object.entries(on)) {
    rendered.listeners[name] = listener as (event: Event) => void;
    if (!rendered.attached.has(name)) {
      const invoker = (event: Event): void => {
        rendered.listeners[name]?.(event);
      };
      rendered.attached.set(name, invoker);
      node.addEventListener(name, invoker);
    }
  }
}

/** The live properties a few parts need: an input's value is not an attribute. */
const PROPERTIES: Readonly<Record<string, readonly string[]>> = {
  input: ["value", "checked", "indeterminate"],
  textarea: ["value"],
  select: ["value"],
  option: ["selected", "disabled"],
};

function syncProperties(rendered: Rendered, attrs: Record<string, unknown>): void {
  const node = rendered.node as HTMLElement;
  const tag = rendered.tag ?? "";
  for (const name of PROPERTIES[tag] ?? []) {
    if (!(name in attrs)) continue;
    const value = attrs[name];
    if ((node as unknown as Record<string, unknown>)[name] !== value) {
      (node as unknown as Record<string, unknown>)[name] = value === true ? true : value === false ? false : String(value ?? "");
    }
  }
}

function createRendered(child: unknown, doc: Document): Rendered | null {
  if (child === null || child === undefined || child === false) return null;
  if (isLiveNode(child)) {
    return {
      node: child as unknown as HTMLElement,
      key: undefined,
      tag: child.nodeType === 1 ? (child as unknown as HTMLElement).tagName.toLowerCase() : undefined,
      ownedAttrs: new Set(),
      listeners: {},
      invoker: undefined,
      attached: new Map(),
      ref: undefined,
      children: [],
    };
  }
  if (isText(child)) {
    const node = doc.createTextNode(String(child));
    return {
      node,
      key: undefined,
      tag: undefined,
      ownedAttrs: new Set(),
      listeners: {},
      invoker: undefined,
      attached: new Map(),
      ref: undefined,
      children: [],
    };
  }
  if (!isElementDescription(child)) return null;
  const node = doc.createElement(child.tag);
  const rendered: Rendered = {
    node,
    key: undefined,
    tag: child.tag,
    ownedAttrs: new Set(),
    listeners: {},
    invoker: undefined,
    attached: new Map(),
    ref: child.ref,
    children: [],
  };
  syncAttrs(rendered, child.attrs ?? {});
  syncListeners(rendered, child.on ?? {});
  syncProperties(rendered, child.attrs ?? {});
  rendered.children = mountChildren(node, child.children ?? [], doc);
  rendered.ref?.(node);
  return rendered;
}

function mountChildren(parent: HTMLElement, children: readonly unknown[], doc: Document): Rendered[] {
  const out: Rendered[] = [];
  for (const child of children) {
    const rendered = createRendered(child, doc);
    if (rendered === null) continue;
    rendered.key = keyOf(child);
    parent.append(rendered.node);
    out.push(rendered);
  }
  return out;
}

function sameNode(a: Rendered, child: unknown): boolean {
  if (isLiveNode(child)) return a.node === child;
  if (isText(child)) return a.tag === undefined && a.node.nodeType === 3;
  if (!isElementDescription(child)) return false;
  return a.tag === child.tag && a.node.nodeType === 1;
}

function updateRendered(rendered: Rendered, child: unknown, doc: Document): void {
  if (isLiveNode(child)) return;
  if (isText(child)) {
    const text = String(child);
    if ((rendered.node as Text).data !== text) (rendered.node as Text).data = text;
    return;
  }
  if (!isElementDescription(child)) return;
  syncAttrs(rendered, child.attrs ?? {});
  syncListeners(rendered, child.on ?? {});
  syncProperties(rendered, child.attrs ?? {});
  patchChildren(rendered, child.children ?? [], doc);
  if (child.ref !== rendered.ref) {
    rendered.ref?.(null);
    rendered.ref = child.ref;
    rendered.ref?.(rendered.node as HTMLElement);
  }
}

function detach(rendered: Rendered): void {
  rendered.ref?.(null);
  rendered.ref = undefined;
  for (const [name, invoker] of rendered.attached) {
    (rendered.node as HTMLElement).removeEventListener?.(name, invoker);
  }
  rendered.attached.clear();
  for (const child of rendered.children) detach(child);
}

function patchChildren(rendered: Rendered, children: readonly unknown[], doc: Document): void {
  const parent = rendered.node as HTMLElement;
  const nextChildren: Rendered[] = [];
  const orderedNodes: ChildNode[] = [];
  const pool = rendered.children;
  const keyedPool = new Map<string, Rendered>();
  for (const candidate of pool) {
    if (candidate.key !== undefined && !keyedPool.has(candidate.key)) {
      keyedPool.set(candidate.key, candidate);
    }
  }
  const used = new Set<Rendered>();

  for (let index = 0; index < children.length; index += 1) {
    const child = children[index];
    if (child === null || child === undefined || child === false) {
      continue;
    }
    const key = keyOf(child);
    let match: Rendered | undefined;
    if (key !== undefined) {
      const candidate = keyedPool.get(key);
      if (candidate !== undefined && !used.has(candidate) && sameNode(candidate, child)) {
        match = candidate;
      }
    }
    if (match === undefined) {
      const positional = pool[index];
      if (positional !== undefined && !used.has(positional) && positional.key === undefined && sameNode(positional, child)) {
        match = positional;
      }
    }
    if (match !== undefined) {
      used.add(match);
      match.key = key;
      updateRendered(match, child, doc);
      nextChildren.push(match);
      orderedNodes.push(match.node);
    } else {
      const created = createRendered(child, doc);
      if (created !== null) {
        created.key = key;
        nextChildren.push(created);
        orderedNodes.push(created.node);
      }
    }
  }

  for (const old of pool) {
    if (!used.has(old)) {
      detach(old);
      old.node.parentNode?.removeChild(old.node);
    }
  }

  placeOrdered(parent, orderedNodes);
  rendered.children = nextChildren;
}

/** Places `ordered` children in `parent` using longest-increasing-subsequence anchors so
 * untouched elements never move (1 list move = 1 `insertBefore`, reversal = n - 1). */
function placeOrdered(parent: Element, ordered: readonly ChildNode[]): void {
  if (ordered.length === 0) return;
  const positions = new Map<ChildNode, number>();
  const length = parent.childNodes.length;
  for (let index = 0; index < length; index += 1) {
    const child = parent.childNodes[index];
    if (child !== undefined) positions.set(child, index);
  }
  const stay = longestIncreasing(ordered, positions);
  let anchor: ChildNode | null = null;
  for (let index = ordered.length - 1; index >= 0; index -= 1) {
    const node = ordered[index];
    if (node === undefined) continue;
    if (stay.has(index)) {
      anchor = node;
      continue;
    }
    parent.insertBefore(node, anchor);
    anchor = node;
  }
}

function longestIncreasing(
  ordered: readonly ChildNode[],
  positions: Map<ChildNode, number>,
): Set<number> {
  const tails: number[] = [];
  const tailIndex: number[] = [];
  const previous = new Array<number>(ordered.length).fill(-1);
  for (let index = 0; index < ordered.length; index += 1) {
    const node = ordered[index];
    const position = node === undefined ? undefined : positions.get(node);
    if (position === undefined) continue;
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if ((tails[middle] ?? 0) < position) low = middle + 1;
      else high = middle;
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

const renderedRoots = new WeakMap<Element, Rendered>();

/** Creates an element tree from a description and tracks its keyed children for `update`. */
export function create(description: unknown, doc: Document = document): Element {
  const rendered = createRendered(description, doc);
  if (rendered === null || rendered.node.nodeType !== 1) {
    throw new Error("render create expected an element description");
  }
  const root = rendered.node as Element;
  renderedRoots.set(root, rendered);
  return root;
}

/** Updates a root previously created with `create` to match `next` in place. */
export function update(root: Element, _prev: unknown, next: unknown): void {
  const rendered = renderedRoots.get(root);
  if (rendered === undefined) return;
  updateRendered(rendered, next, root.ownerDocument ?? document);
}

/** Patches the host's light DOM to match the tree. The host element itself is
 * never touched — it is the custom element, not the component's markup. */
export function patch(host: HTMLElement, children: readonly unknown[], state: { children: Rendered[] }, doc: Document): void {
  const fakeParent: Rendered = {
    node: host,
    key: undefined,
    tag: host.tagName.toLowerCase(),
    ownedAttrs: new Set(),
    listeners: {},
    invoker: undefined,
    attached: new Map(),
    ref: undefined,
    children: state.children,
  };
  patchChildren(fakeParent, children, doc);
  state.children = fakeParent.children;
}

export function detachAll(state: { children: Rendered[] }): void {
  for (const child of state.children) detach(child);
  state.children = [];
}

const VOID_TAGS: ReadonlySet<string> = new Set(["input", "br", "hr", "img", "meta", "link"]);

function escapeText(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function escapeAttr(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
}

/** The server half: one tree becomes the markup `patch` would have built. */
export function serialize(child: unknown): string {
  if (child === null || child === undefined || child === false) return "";
  if (isLiveNode(child)) return "";
  if (isText(child)) return escapeText(String(child));
  if (!isElementDescription(child)) return "";
  let out = "<" + child.tag;
  for (const [key, value] of Object.entries(child.attrs ?? {})) {
    if (value === undefined || value === false || value === null) continue;
    if (value === true) {
      out += " " + key;
    } else {
      out += " " + key + '="' + escapeAttr(String(value)) + '"';
    }
  }
  out += ">";
  if (!VOID_TAGS.has(child.tag)) {
    for (const nested of child.children ?? []) {
      out += serialize(nested);
    }
    out += "</" + child.tag + ">";
  }
  return out;
}
