// Extra controller methods on a strict element's `api`, for the definition's
// `extendApi` hook.
//
// `withMethods` layers the methods over the primitive's api by prototype, so
// the primitive's getters (`page`, `open`) stay live instead of being copied
// once, and a method may reuse a getter's name. `WithApi` gives the element
// class the extended `api` type, which the definition hook cannot infer.
//
// @stable — follows semver.

/** The primitive's api with `extra` defined over it. */
export function withMethods<Api extends object, Extra extends object>(api: Api, extra: Extra): Api & Extra {
  return Object.create(api, Object.getOwnPropertyDescriptors(extra)) as Api & Extra;
}

type ElementClass = abstract new () => HTMLElement & { readonly api: unknown };

/** An element class whose instances' `api` carries `Extra` beside the primitive's methods. */
export type WithApi<Class extends ElementClass, Extra extends object> = Class & {
  new (): Omit<InstanceType<Class>, "api"> & { readonly api: Omit<InstanceType<Class>["api"], keyof Extra> & Extra };
};
