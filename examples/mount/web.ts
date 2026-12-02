// The custom-element adapter's mount helper, ported from the reference kit's
// examples/mount/web.ts.
//
// Reference: examples/mount/web.ts takes a module whose `mount(host)` returns
// the unmount, calls it, and returns a function that also clears the host. The
// helper is adapter-shaped rather than kit-shaped on purpose: each adapter's
// example module exposes its own `mount`, because each adapter attaches to a
// host element differently (React renders a tree, a custom element upgrades in
// place).
//
// The kit's web adapter is @bevelo/web's defineElement, so a module's `mount`
// is what @bevelo/web's element does not do for you: create the element, place
// it, and connect the instance. `mount` here is the calling convention the
// generated tree will use once it grows a `components/<name>/web/` branch; the
// variant tree is React-only today because the examples registry is the React
// adapter's (`Example` is a render function, not a custom element).

/** One web-adapter example module: the adapter's own mount function. */
export interface WebExampleModule {
  /** Connects the example to a host element; returns its teardown, if any. */
  mount(host: HTMLElement): (() => void) | void;
}

/**
 * Runs a web-adapter example's own mount in a host element and returns the
 * teardown. The teardown also empties the host, so a frame can hand the same
 * element to the next example without knowing what the last one appended.
 */
export function mount(module: WebExampleModule, host: HTMLElement): () => void {
  const unmount = module.mount(host);
  return () => {
    unmount?.();
    host.replaceChildren();
  };
}
