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

/** Builds a detached element from a description. HTML only; SVG needs a
 * namespace, which no current component renders. */
export function create(description: Description): HTMLElement {
  const element = document.createElement(description.tag);
  const record = bound(element);
  record[LISTENERS] = new Map();
  record[DESCRIPTION] = description;
  applyAttrs(element, undefined, description.attrs);
  applyListeners(element, undefined, description.on);
  appendChildren(element, description.children);
  description.ref?.(element);
  return element;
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
    if (isElement(child)) {
      element.append(create(child));
    }
  }
}

function detach(element: Element): void {
  const description = bound(element)[DESCRIPTION];
  description?.ref?.(null);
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
 * Patches `parent`'s children to match `next`.
 *
 * Keyed children keep their DOM nodes across a reorder: everything is patched
 * first, then the new order is established by moving nodes, so a node that
 * only moved is never recreated (and never loses focus). Unkeyed children
 * patch by position, which is the cheap common case. An element whose tag
 * changed, or text where an element was, is replaced.
 */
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

  const nodes = [...parent.childNodes] as ChildNode[];

  // Positional patch: no keys, no length change, so nothing moves.
  if (!keyed && before.length === after.length) {
    for (let index = 0; index < after.length; index += 1) {
      patchNode(parent, nodes[index] ?? null, before[index], after[index], report, index);
    }
    return;
  }

  const pool = new Map<string, { node: ChildNode; previous: Child }>();
  before.forEach((child, index) => {
    const node = nodes[index];
    if (node) {
      pool.set(keyOf(child, index), { node, previous: child });
    }
  });

  const ordered: ChildNode[] = [];
  after.forEach((child, index) => {
    const id = keyOf(child, index);
    const hit = pool.get(id);
    if (hit && signatureOf(hit.previous) === signatureOf(child)) {
      pool.delete(id);
      patchNode(parent, hit.node, hit.previous, child, report, index);
      ordered.push(hit.node);
      return;
    }
    const node = childToNode(child);
    if (node) {
      report.created += 1;
      ordered.push(node);
    }
  });

  for (const { node } of pool.values()) {
    removeChild(node);
    report.removed += 1;
  }

  ordered.forEach((node, index) => {
    const current = parent.childNodes[index];
    if (current !== node) {
      parent.insertBefore(node, current ?? null);
    }
  });
}

function childToNode(child: Child): ChildNode | null {
  const text = textOf(child);
  if (text !== undefined) {
    return document.createTextNode(text);
  }
  if (isElement(child)) {
    return create(child);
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
      parent.append(replacement);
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
    const replacement = create(next);
    report.replaced += 1;
    if (node) {
      detachIfElement(node);
      node.replaceWith(replacement);
    } else {
      parent.insertBefore(replacement, parent.childNodes[index] ?? null);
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
  if (before?.ref !== next.ref) {
    before?.ref?.(null);
    next.ref?.(element);
  }
}

/** Patches a live element to a new description. Returns what changed. */
export function update(element: Element, previous: Description, next: Description): PatchReport {
  const report: PatchReport = { created: 0, updated: 0, removed: 0, replaced: 0 };
  if (previous.tag.toLowerCase() !== next.tag.toLowerCase()) {
    const replacement = create(next);
    detach(element);
    element.replaceWith(replacement);
    report.replaced += 1;
    return report;
  }
  patchElement(element, previous, next, report);
  return report;
}
