// Server markup, and what to do with it when the client arrives.
//
// The two halves are `renderElementMarkup` (a string, no DOM, usable from a
// render on the server) and `adoptServerMarkup` (runs in `connectedCallback`).
// The server half writes the host element with the component's described markup
// inside it; the client half is handed that same element, already containing the
// markup, and has to decide what to do with it.
//
// The decision: the server root is replaced in place by the live element the
// component builds, and focus inside the server tree moves to the node that
// stands where the focused one stood. That is hydration's payoff without a
// second renderer — no duplicated markup, no moment where the host holds two
// trees, and a focused control that keeps the caret.
//
// What is deliberately not done: patching the server's nodes in place.
// `render.ts` remembers, per element, the listeners it attached, and its whole
// contract is "this renderer created every node it patches"; a node adopted from
// markup has no such record, so patching it would double-attach listeners or
// silently attach none. The alternative is to teach `@bevelo/core/render` to bind
// a foreign tree, which is a change of ownership for the whole kit — every
// patched node would have to answer "did I create this?" — and it belongs in the
// renderer's own wave, not inside an adapter. So this module says what it buys
// instead of pretending to more.
//
// @experimental — the web distribution's shape may change in any minor release.

import { toMarkup } from "@bevelo/core/markup";
import type { Description } from "@bevelo/core/description";
import { attributeNameFor, codecFor } from "./coercion";
import type { Coercion } from "./coercion";

/** What the connect path found, and what it did with it. */
export type HydrationStatus =
  /** Nothing rendered on the server: mount normally. */
  | "empty"
  /** Server markup matched the client's root: it was replaced by the live tree. */
  | "adopted"
  /** Server markup did not match (orphaned markup, a different props version,
   * or a client-side mount after SSR): it was discarded. */
  | "discarded";

/**
 * The index path from `root` to `node` through element children, or
 * `undefined` when `node` is not inside `root`.
 *
 * Position, not a selector: the live tree may not carry the same classes or ids
 * (a server may have written different ones), but it renders the same shape.
 * Text nodes are not counted, because only an element can take focus and only an
 * element's position is what the two renders have to agree on.
 */
function pathWithin(root: Element, node: Element): readonly number[] | undefined {
  const path: number[] = [];
  let current: Element | null = node;
  while (current !== null && current !== root) {
    const parent: Element | null = current.parentElement;
    if (parent === null) {
      return undefined;
    }
    path.unshift([...parent.children].indexOf(current));
    current = parent;
  }
  return current === root ? path : undefined;
}

/** The element at an index path, or `undefined` when the live tree is shorter. */
function elementAt(root: Element, path: readonly number[]): HTMLElement | undefined {
  let current: Element = root;
  for (const index of path) {
    const next = current.children[index];
    if (next === undefined) {
      return undefined;
    }
    current = next;
  }
  return current instanceof HTMLElement ? current : undefined;
}

/**
 * Replaces server-rendered markup in `host` with the live element.
 *
 * `host` is the custom element itself. Its first element child is the server's
 * component root; the tag has to agree with what the client built, which is the
 * one check that is cheap and meaningful — the rest of the tree is checked by
 * the component's own first render, which is a patch of `live`.
 */
export function adoptServerMarkup(host: HTMLElement, live: HTMLElement): HydrationStatus {
  const serverRoot = host.firstElementChild;
  if (serverRoot === null) {
    return "empty";
  }
  if (serverRoot.tagName.toLowerCase() !== live.tagName.toLowerCase()) {
    while (host.firstChild !== null) {
      host.removeChild(host.firstChild);
    }
    return "discarded";
  }

  // What had focus, captured before the tree moves: the caret in a server-rendered
  // input is the one piece of state a replacement would otherwise lose.
  const document_ = host.ownerDocument;
  const active = document_.activeElement;
  const focusedPath =
    active instanceof HTMLElement && serverRoot.contains(active) && active !== serverRoot
      ? pathWithin(serverRoot, active)
      : undefined;

  while (host.firstChild !== null) {
    host.removeChild(host.firstChild);
  }
  host.append(live);

  if (focusedPath !== undefined) {
    const target = elementAt(live, focusedPath);
    target?.focus();
  }
  return "adopted";
}

/** A factory that can describe itself: what `@bevelo/core`'s `defineComponent`
 * returns, without the adapter naming its whole type. */
export interface DescribingFactory<Props> {
  describe?(props?: Props): { readonly description: Description; dispose(): void };
}

/** What the server renderer needs to know about the definition. */
export interface RenderElementOptions {
  tag: string;
  /** The attribute-capable props and their coercions: the same table the
   * element reads its attributes with, so the host attributes it writes are
   * exactly the ones the client reads back. */
  bindings?: Record<string, Coercion>;
  /**
   * Mark the host element for hydration: the client should adopt this markup
   * rather than mount over it.
   *
   * It is a marker on the element, not a fact of the definition, because the
   * same tag has to serve a host that authors light-DOM children (adopt those)
   * and one that hydrates a server render (replace that); the tag cannot decide
   * between them, and a second tag name per component would fork every
   * definition and every stylesheet that names one.
   */
  hydrate?: boolean;
}

/**
 * The host element with the component's markup inside it, as a string.
 *
 * No DOM: `describe` runs the component's setup and view without mounting, and
 * `toMarkup` serialises the description, so this is callable from a server
 * render. Attributes are written for the props that have a string form; the
 * component's own markup carries everything else, and the released scope leaves
 * no listener behind.
 */
export function renderElementMarkup<Props extends Record<string, unknown>>(
  factory: DescribingFactory<Props>,
  options: RenderElementOptions,
  props: Props,
): string {
  const attributes: Record<string, string> = {};
  for (const [name, coercion] of Object.entries(options.bindings ?? {})) {
    const value = props[name];
    if (value === undefined) {
      continue;
    }
    const text = codecFor(coercion).write(value);
    if (text !== null) {
      attributes[attributeNameFor(name)] = text;
    }
  }
  const describe = factory.describe;
  if (describe === undefined) {
    throw new Error(
      `<${options.tag}> cannot be rendered on a server: the factory has no describe(), so the component's markup cannot be produced without a DOM.`,
    );
  }
  if (options.hydrate === true) {
    // Presence attribute: the client reads it before it builds anything.
    attributes.hydrate = "";
  }
  const described = describe(props);
  try {
    const children: Description[] = [described.description];
    return toMarkup({ tag: options.tag, attrs: attributes, children });
  } finally {
    described.dispose();
  }
}
