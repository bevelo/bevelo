// Host DOM into the kit's description children.
//
// The React adapter converts JSX (packages/react/src/children.tsx). The web
// adapter has the other input shape: a host hands back real nodes. This converts
// them into the same description tree, so a component that renders host content
// (a virtual list's rows, a menu's items) works through either adapter.
//
// What survives: element structure, attributes, and text. What does not: event
// listeners and properties that are not attributes. A description is data, so a
// handler attached to a host node cannot be carried into one — a host that needs
// interactive row content should build it from descriptions (or use the React
// adapter, where the conversion preserves handlers).
//
// Internal: not exported from any public subpath.

import type { Child, AttrValue } from "@bevelo/core";

const SKIPPED = new Set(["script", "style"]);
const SKIPPED_ATTRIBUTES = new Set(["contenteditable", "style"]);

/**
 * Converts DOM nodes into description children.
 *
 * `style` is skipped rather than stringified: the renderer's attribute channel
 * writes attributes and the component owns the row's geometry, so a host style
 * attribute would either be overwritten or fight the row's own layout. Set row
 * appearance through the stylesheet instead.
 */
export function nodeToChildren(nodes: Node | readonly Node[] | null | undefined): Child[] {
  if (nodes === null || nodes === undefined) {
    return [];
  }
  const list = Array.isArray(nodes) ? nodes : [nodes as Node];
  const children: Child[] = [];
  for (const node of list) {
    const converted = convertNode(node);
    if (converted !== undefined) {
      children.push(converted);
    }
  }
  return children;
}

function convertNode(node: Node): Child | undefined {
  if (node.nodeType === 3) {
    const text = node.nodeValue ?? "";
    return text === "" ? undefined : text;
  }
  if (node.nodeType !== 1) {
    return undefined;
  }
  const element = node as Element;
  const tag = element.tagName.toLowerCase();
  if (SKIPPED.has(tag)) {
    return undefined;
  }
  const attrs: Record<string, AttrValue> = {};
  for (const attribute of Array.from(element.attributes)) {
    if (SKIPPED_ATTRIBUTES.has(attribute.name)) {
      continue;
    }
    attrs[attribute.name] = attribute.value;
  }
  const children = nodeToChildren(Array.from(element.childNodes));
  return { tag, attrs, children };
}
