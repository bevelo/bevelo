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
// @internal — the elements are the public surface.

// @experimental — the strict adapter surface follows the primitives; it becomes @stable when they do.

import type { Child } from "@ui-kit/core";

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

type TreeChild = Child | Node | null | undefined | false;

function isText(child: unknown): child is string | number {
  return typeof child === "string" || typeof child === "number";
}

function isLiveNode(child: unknown): child is Node {
  return typeof Node !== "undefined" && child instanceof Node;
}

interface ElementDescription {
  tag: string;
  attrs?: Record<string, unknown>;
  on?: Record<string, (event: never) => void>;
  children?: readonly TreeChild[];
  key?: string | number;
  ref?: (el: HTMLElement | null) => void;
}

function isElementDescription(child: unknown): child is ElementDescription {
  return (
    child !== null &&
    child !== undefined &&
    (child as unknown) !== false &&
    !isText(child) &&
    !isLiveNode(child) &&
    typeof child === "object" &&
    typeof (child as ElementDescription).tag === "string"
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
  for (const key of [...rendered.ownedAttrs]) {
    if (!(key in attrs) || attrs[key] === undefined || attrs[key] === false || attrs[key] === null) {
      node.removeAttribute(key);
      rendered.ownedAttrs.delete(key);
    }
  }
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === false || value === null) continue;
    const text = value === true ? "" : String(value);
    if (node.getAttribute(key) !== text) node.setAttribute(key, text);
    rendered.ownedAttrs.add(key);
  }
}

function syncListeners(rendered: Rendered, on: Record<string, (event: never) => void>): void {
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
  syncListeners(rendered, (child.on ?? {}) as never);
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
  syncListeners(rendered, (child.on ?? {}) as never);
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
  const fresh: (Rendered | null)[] = [];
  const pool = [...rendered.children];
  const used = new Set<Rendered>();

  for (let index = 0; index < children.length; index += 1) {
    const child = children[index];
    if (child === null || child === undefined || child === false) {
      fresh.push(null);
      continue;
    }
    const key = keyOf(child);
    let match: Rendered | undefined;
    if (key !== undefined) {
      match = pool.find((candidate) => !used.has(candidate) && candidate.key === key && sameNode(candidate, child));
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
      fresh.push(match);
    } else {
      const created = createRendered(child, doc);
      if (created !== null) created.key = key;
      fresh.push(created);
    }
  }

  for (const old of rendered.children) {
    if (!used.has(old)) {
      detach(old);
      old.node.parentNode?.removeChild(old.node);
    }
  }

  // Reorder: walk the wanted list and insert each node before the node that
  // should follow it. Appending in order is enough — insertBefore with a null
  // reference appends, and nodes already in place are a no-op move.
  let cursor = 0;
  for (const next of fresh) {
    if (next === null) continue;
    const reference = parent.childNodes[cursor] ?? null;
    if ((reference as Node | null) !== next.node) {
      parent.insertBefore(next.node, reference);
    }
    cursor += 1;
  }
  rendered.children = fresh.filter((entry): entry is Rendered => entry !== null);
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
