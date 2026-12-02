// The element registry, behind one guard.
//
// "Importing @bevelo/web must not touch a document" is what makes the package
// SSR-safe, and the sharp edge is registration: every element module defines
// its tag at module top level, so on a server with no DOM that call is the
// difference between a render and a `ReferenceError`. Every access to
// `customElements` (and to `document`, for a customised built-in) goes through
// this module, which answers "is there a registry" without assuming one, so no
// element module carries its own copy of the guard.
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

