// Extra controller methods on a strict element's `api`.
//
// The `api` getter `defineStrictElement` installs hands back the primitive's own
// api. A component whose other adapters offer a richer controller (an
// `openAll`, a `play`, a `focus(row)`) gets the same methods on the element by
// wrapping that getter here, so the element stays the one scripted channel and
// the primitive keeps no adapter-only methods.
//
// @stable — follows semver.

type ElementClass = abstract new () => HTMLElement & { readonly api: unknown };

/** An element class whose instances' `api` carries `Extra` beside the primitive's methods. */
export type WithApi<Class extends ElementClass, Extra extends object> = Class & {
  new (): Omit<InstanceType<Class>, "api"> & { readonly api: InstanceType<Class>["api"] & Extra };
};

/**
 * Replaces `api` on an element class with the primitive's api plus `extra`.
 * `extra` runs on each read with the primitive's api and the connected host,
 * so the methods always act on the live instance.
 */
export function extendApi<Class extends ElementClass, Extra extends object>(
  element: Class,
  extra: (api: InstanceType<Class>["api"], host: InstanceType<Class>) => Extra,
): WithApi<Class, Extra> {
  const read = Object.getOwnPropertyDescriptor(element.prototype, "api")?.get;
  if (read === undefined) {
    throw new Error("extendApi: the element class has no api getter");
  }
  Object.defineProperty(element.prototype, "api", {
    configurable: true,
    get(this: InstanceType<Class>): unknown {
      const api = read.call(this) as InstanceType<Class>["api"];
      // Defined, not assigned: an extra method may share its name with one of the
      // primitive's getters (a collapsible's `open`), which assignment refuses.
      return Object.create(api as object, Object.getOwnPropertyDescriptors(extra(api, this))) as unknown;
    },
  });
  return element as WithApi<Class, Extra>;
}
