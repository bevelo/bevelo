// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
// A token input's DOM: renders a value into a contenteditable element and
// reads what the browser did back as a value. This module owns every child of
// the editor; a framework renders only inside each token's content element,
// which keeps its identity while its token stays.
//
// The shape is what the three engines need to place a caret: text nodes; a
// host per token, `span[contenteditable=false]`; a zero-width space on both
// sides of every host, without which Firefox cannot put the caret between two
// tokens or after a final one; and a trailing <br> when the text ends in a new
// line or a token, so the last line has a height. Offsets skip the zero-width
// spaces, and a host spans one offset.
//
// Internal module: not a public subpath.

import type { SegmentToken, TokenSegments } from "../primitives/token-segments-logic";
import type { TokenTextRange } from "../primitives/token-input-model";

const ANCHOR = "​";
// Hidden from sight, never from assistive technology.
const VISUALLY_HIDDEN =
  "position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap";
const HOST = "data-token-id";
const SENTINEL_ATTRIBUTE = "data-token-sentinel";
const SENTINEL = Symbol("sentinel");

type Desired = string | SegmentToken | typeof SENTINEL;

/** What a token says to screen readers after its label: its kind and a status. */
export const describeToken = (token: SegmentToken): string =>
  `${token.type}${token.status === "pending" ? ", loading" : token.status === "error" ? ", failed" : ""}`;

const isToken = (segment: unknown): segment is SegmentToken => typeof segment === "object" && segment !== null;

/** What a value renders as, child by child. */
function layout(value: TokenSegments): Desired[] {
  const nodes: Desired[] = [];
  value.forEach((segment, index) => {
    const last = nodes.length - 1;
    if (isToken(segment)) {
      if (typeof nodes[last] === "string") nodes[last] = `${nodes[last] as string}${ANCHOR}`;
      else nodes.push(ANCHOR);
      nodes.push(segment, ANCHOR);
      return;
    }
    if (index > 0 && typeof nodes[last] === "string") nodes[last] = `${nodes[last] as string}${segment}`;
    else nodes.push(segment);
  });
  const last = value[value.length - 1];
  if (isToken(last) || (typeof last === "string" && last.endsWith("\n"))) nodes.push(SENTINEL);
  return nodes;
}

const isElement = (node: Node | null | undefined): node is Element => node?.nodeType === 1;
const isText = (node: Node | null | undefined): node is Text => node?.nodeType === 3;
const isHost = (node: Node | null | undefined): node is HTMLElement => isElement(node) && node.hasAttribute(HOST);
const isSentinel = (node: Node | null | undefined): boolean => isElement(node) && node.hasAttribute(SENTINEL_ATTRIBUTE);
const realLength = (text: string): number => text.replaceAll(ANCHOR, "").length;

/** One token's host, as a framework renders into it. */
export interface TokenHost {
  readonly id: string;
  readonly token: SegmentToken;
  /** The element a framework renders the token's content into. */
  readonly content: HTMLElement;
}

export interface TokenViewOptions {
  /** The visually hidden kind and status each host carries after its content. */
  readonly describe: (token: SegmentToken) => string;
  /** Whether a framework renders each token's content; without it a host shows the token's label. */
  readonly customContent: () => boolean;
  /** Hosts were added or removed, so a framework renders into the new ones. */
  readonly onHosts: () => void;
}

export interface TokenView {
  render(value: TokenSegments): void;
  read(): TokenSegments;
  selection(): TokenTextRange | null;
  select(range: TokenTextRange): void;
  rectAt(offset: number): { readonly x: number; readonly y: number; readonly height: number } | null;
  offsetAt(node: Node, offset: number): number;
  /** Whether a DOM point is inside a token's host. */
  inHost(node: Node | null): boolean;
  hosts(): readonly TokenHost[];
  hostElement(id: string): HTMLElement | undefined;
  showLabels(): void;
  destroy(): void;
}

interface HostEntry {
  readonly host: HTMLElement;
  readonly content: HTMLElement;
  readonly label: HTMLElement;
  readonly labelText: Text;
  token: SegmentToken;
}

export function createTokenView(el: HTMLElement, options: TokenViewOptions): TokenView {
  const doc = el.ownerDocument;
  const entries = new Map<string, HostEntry>();
  let hostCount = 0;

  function hostFor(token: SegmentToken): HTMLElement {
    const id = token.id!;
    let entry = entries.get(id);
    if (entry === undefined) {
      const host = doc.createElement("span");
      host.setAttribute(HOST, id);
      host.setAttribute("contenteditable", "false");
      host.setAttribute("spellcheck", "false");
      host.setAttribute("data-slot", "token-input-host");
      // One atomic box: a press past a final token resolves after it, not into it.
      host.style.display = "inline-block";
      host.style.userSelect = "all";
      const content = doc.createElement("span");
      const label = doc.createElement("span");
      label.style.cssText = VISUALLY_HIDDEN;
      label.setAttribute("data-slot", "token-input-token-label");
      host.append(content, label);
      entry = { host, content, label, labelText: doc.createTextNode(""), token };
      entries.set(id, entry);
    }
    entry.token = token;
    const description = ` ${options.describe(token)}`;
    if (entry.label.textContent !== description) entry.label.textContent = description;
    showLabel(entry);
    entry.host.setAttribute("data-token-type", token.type);
    entry.host.toggleAttribute("data-pending", token.status === "pending");
    entry.host.toggleAttribute("data-error", token.status === "error");
    return entry.host;
  }

  // A host shows its token's label until a framework renders its content. Only
  // the label's own node moves, so content a framework is still removing stays.
  function showLabel({ content, labelText, token }: HostEntry): void {
    if (options.customContent()) {
      labelText.remove();
      return;
    }
    if (labelText.data !== token.label) labelText.data = token.label;
    if (labelText.parentNode !== content) content.prepend(labelText);
  }

  // Patches the children to match the value, reusing text nodes and hosts, so
  // the caret, spelling marks and framework content survive.
  function render(value: TokenSegments): void {
    const used = new Set<string>();
    let cursor = el.firstChild;
    for (const item of layout(value)) {
      if (item === SENTINEL) {
        if (isSentinel(cursor)) cursor = cursor!.nextSibling;
        else el.insertBefore(doc.createElement("br"), cursor).setAttribute(SENTINEL_ATTRIBUTE, "");
        continue;
      }
      if (typeof item === "string") {
        if (isText(cursor)) {
          if (cursor.data !== item) cursor.data = item;
          cursor = cursor.nextSibling;
        } else {
          el.insertBefore(doc.createTextNode(item), cursor);
        }
        continue;
      }
      const element = hostFor(item);
      used.add(item.id!);
      if (cursor === element) cursor = cursor.nextSibling;
      else el.insertBefore(element, cursor);
    }
    while (cursor !== null) {
      const next = cursor.nextSibling;
      cursor.remove();
      cursor = next;
    }
    let changed = false;
    for (const [id, entry] of entries) {
      if (used.has(id)) continue;
      entry.host.remove();
      entries.delete(id);
      changed = true;
    }
    if (changed || used.size !== hostCount) {
      hostCount = used.size;
      options.onHosts();
    }
  }

  // The value the DOM holds now: text without anchors and a token per known
  // host. A host the browser removed is a removed token. Anything else, like a
  // <div> an engine wrapped a line in, becomes its text.
  function read(): TokenSegments {
    const value: (string | SegmentToken)[] = [];
    const walk = (parent: Node, nested: boolean): void => {
      parent.childNodes.forEach((node, index) => {
        if (isText(node)) {
          value.push(node.data.replaceAll(ANCHOR, ""));
          return;
        }
        if (!isElement(node)) return;
        if (isHost(node)) {
          const entry = entries.get(node.getAttribute(HOST)!);
          if (entry !== undefined && entry.host === node) value.push(entry.token);
          return;
        }
        if (isSentinel(node)) return;
        const name = node.localName;
        if (name === "br") {
          value.push("\n");
          return;
        }
        const block = name === "div" || name === "p";
        if (block && (index > 0 || nested)) value.push("\n");
        walk(node, nested || block);
      });
    };
    walk(el, false);
    return value;
  }

  function hostOf(node: Node | null): HTMLElement | null {
    const element = isElement(node) ? node : (node?.parentElement ?? null);
    const host = element?.closest<HTMLElement>(`[${HOST}]`) ?? null;
    return host !== null && el.contains(host) ? host : null;
  }

  function lengthOf(node: Node): number {
    if (isText(node)) return realLength(node.data);
    if (isHost(node)) return 1;
    if (isSentinel(node)) return 0;
    if (isElement(node) && node.localName === "br") return 1;
    let total = 0;
    node.childNodes.forEach((child) => {
      total += lengthOf(child);
    });
    return total;
  }

  // Where a node starts, in offsets: the length of everything before it.
  function startOf(node: Node): number {
    let total = 0;
    for (let current: Node | null = node; current !== null && current !== el; current = current.parentNode) {
      for (let sibling = current.previousSibling; sibling !== null; sibling = sibling.previousSibling) {
        total += lengthOf(sibling);
      }
    }
    return total;
  }

  // A DOM point as an offset. Inside a host, the token's start, or its end
  // with `after`, since nothing inside a token is a caret position.
  function offsetOf(node: Node, offset: number, after = false): number {
    const host = hostOf(node);
    if (host !== null) return startOf(host) + (after || (host === node && offset > 0) ? 1 : 0);
    if (isText(node)) return startOf(node) + realLength(node.data.slice(0, offset));
    let total = node === el ? 0 : startOf(node);
    for (let index = 0; index < offset && index < node.childNodes.length; index += 1) {
      total += lengthOf(node.childNodes[index]!);
    }
    return total;
  }

  // An offset as a DOM point: inside a text node, after the anchor that
  // follows a host and before the one that precedes the next.
  function pointAt(offset: number): readonly [Node, number] {
    let remaining = offset;
    for (const child of Array.from(el.childNodes)) {
      if (isText(child)) {
        const data = child.data;
        const length = realLength(data);
        if (remaining <= length) {
          let index = data.startsWith(ANCHOR) && data.length > 1 ? 1 : 0;
          for (let counted = 0; counted < remaining; index += 1) {
            if (data[index] !== ANCHOR) counted += 1;
          }
          return [child, index];
        }
        remaining -= length;
      } else {
        remaining -= lengthOf(child);
      }
    }
    return [el, el.childNodes.length - (isSentinel(el.lastChild) ? 1 : 0)];
  }

  function selection(): TokenTextRange | null {
    const selected = doc.getSelection();
    if (selected === null || selected.rangeCount === 0 || !el.contains(selected.anchorNode)) return null;
    const range = selected.getRangeAt(0);
    const start = offsetOf(range.startContainer, range.startOffset);
    const end = offsetOf(range.endContainer, range.endOffset, !range.collapsed);
    return { start: Math.min(start, end), end: Math.max(start, end) };
  }

  function select({ start, end }: TokenTextRange): void {
    const selected = doc.getSelection();
    if (selected === null) return;
    const [startNode, startOffset] = pointAt(start);
    const [endNode, endOffset] = start === end ? [startNode, startOffset] : pointAt(end);
    const current = selected.rangeCount > 0 ? selected.getRangeAt(0) : null;
    if (
      current !== null &&
      current.startContainer === startNode &&
      current.startOffset === startOffset &&
      current.endContainer === endNode &&
      current.endOffset === endOffset
    ) {
      return;
    }
    selected.setBaseAndExtent(startNode, startOffset, endNode, endOffset);
  }

  // The caret's box at an offset. A collapsed range in non-empty text measures
  // in every engine; an empty line or a point next to a host measures zero, so
  // the neighbouring character or host stands in.
  function rectAt(offset: number): { x: number; y: number; height: number } | null {
    if (!el.isConnected) return null;
    const [node, index] = pointAt(offset);
    const range = doc.createRange();
    range.setStart(node, index);
    range.collapse(true);
    const rect = range.getBoundingClientRect();
    if (rect.height > 0) return { x: rect.x, y: rect.y, height: rect.height };
    if (isText(node) && index > 0) {
      range.setStart(node, index - 1);
      range.setEnd(node, index);
      const before = range.getBoundingClientRect();
      if (before.height > 0) return { x: before.right, y: before.y, height: before.height };
    }
    const previous = isText(node) ? node.previousSibling : node.childNodes[index - 1];
    if (isHost(previous)) {
      const box = previous.getBoundingClientRect();
      return { x: box.right, y: box.y, height: box.height };
    }
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return {
      x: box.x + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth),
      y: box.y + parseFloat(style.paddingTop) + parseFloat(style.borderTopWidth),
      height: parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2,
    };
  }

  return {
    render,
    read,
    selection,
    select,
    rectAt,
    offsetAt: (node, offset) => offsetOf(node, offset),
    inHost: (node) => hostOf(node) !== null,
    hosts: () => Array.from(entries, ([id, { token, content }]) => ({ id, token, content })),
    hostElement: (id) => entries.get(id)?.host,
    showLabels: () => entries.forEach(showLabel),
    destroy() {
      entries.clear();
      hostCount = 0;
      options.onHosts();
    },
  };
}

/**
 * The same DOM as markup, for a server render that hydrates without the
 * editor jumping. Hosts carry their label; the client replaces them on bind.
 */
export function renderTokenViewHtml(value: TokenSegments, describe: (token: SegmentToken) => string = describeToken): string {
  const escape = (text: string): string => text.replace(/[&<>"]/gu, (char) => `&#${char.charCodeAt(0)};`);
  return layout(value)
    .map((item) => {
      if (item === SENTINEL) return `<br ${SENTINEL_ATTRIBUTE}="">`;
      if (typeof item === "string") return escape(item);
      return `<span contenteditable="false" spellcheck="false" style="display:inline-block;user-select:all" data-slot="token-input-host" data-token-type="${escape(item.type)}"><span>${escape(item.label)}</span><span data-slot="token-input-token-label" style="${VISUALLY_HIDDEN}"> ${escape(describe(item))}</span></span>`;
    })
    .join("");
}
