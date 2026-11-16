// The element registry, behind one guard.
//
// "Importing @ui-kit/web must not touch a document" is what makes the package
// SSR-safe, and the sharp edge is registration: a generated element file calls
// `defineElement` at module top level, so on a server with no DOM that call is
// the difference between a render and a `ReferenceError`. Every access to
// `customElements` (and to `document`, for a customised built-in) goes through
// this module, which answers "is there a registry" without assuming one.
//
// The rejected alternative is the one the reference takes — check
// `typeof customElements === "undefined"` inline at each call site — which puts
// the same guard in twenty generated files and in every hand-written definition,
// and makes the rule unenforceable when one of them forgets.
//
// @experimental — the web distribution's shape may change in any minor release.

/** Whether this host can register custom elements at all. */
export function hasElementRegistry(): boolean {
  return typeof customElements !== "undefined";
}

/** The default base class; `HTMLElement` itself when there is no DOM. */
export function elementBase(): typeof HTMLElement {
  return typeof HTMLElement === "undefined"
    ? (class {} as unknown as typeof HTMLElement)
    : HTMLElement;
}

/**
 * Registers a definition, answering whether the host took it.
 *
 * An existing registration is left alone: two modules defining one tag is a
 * double import of the package, and throwing there would break a host whose
 * bundler deduped the module on one path and not the other.
 */
export function registerElement(
  tag: string,
  constructor: CustomElementConstructor,
  extendsTag?: string,
): boolean {
  if (!hasElementRegistry()) {
    return false;
  }
  if (customElements.get(tag) !== undefined) {
    return false;
  }
  if (extendsTag === undefined) {
    customElements.define(tag, constructor);
  } else {
    customElements.define(tag, constructor, { extends: extendsTag });
  }
  return true;
}

/**
 * The base class a customised built-in has to extend.
 *
 * Read from an element the DOM creates rather than from a tag-to-constructor
 * table: a table is a list that goes stale, and the registry constructs the
 * class through the built-in's own constructor either way. Only called when a
 * registry exists, because it needs a document.
 */
export function customisedBase(extendsTag: string): typeof HTMLElement {
  const created = document.createElement(extendsTag);
  return created.constructor as unknown as typeof HTMLElement;
}
