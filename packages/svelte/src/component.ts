// The Svelte adapter's pure half: props in, instance props out.
//
// Svelte 5 components are compiled .svelte files, not objects a library can
// build at runtime, so the wrapper a host imports is a generated .svelte file
// (one per component) delegating to a single generic `adapter.svelte`. What is
// left in TypeScript is the part that has no lifecycle in it: translating a
// host's props into the props the instance sees. That keeps the lifetime rules
// (create, place, update, dispose) in one .svelte file next to the hooks that
// enforce them, and keeps the translation testable without a component.
//
// Two channels are translated, the same two the React adapter translates:
//
//   children  a `children` snippet is the framework's own content, and it is
//             rendered into the component's content slot (`instance.slots.content`)
//             by moving the wrapper the snippet rendered into. Svelte has no
//             portal, so the adapter renders the snippet in its own element and
//             re-parents that element into the slot after mount; Svelte's
//             anchors travel with it, so the nodes stay live and reactive.
//             A plain value (a `Child[]` description tree) is the schema's own
//             `children` prop and takes the prop channel instead, exactly as it
//             did before slots existed.
//
//   events    the schema names a callback the way the kit thinks about it
//             (`onPress`, `onCheckedChange`), while a Svelte host reaches for
//             the DOM idiom (`onClick`, `onChange`). A wrapper declares the alias
//             (`events: { onClick: "onPress" }`) and the adapter feeds the alias
//             to the schema prop, wrapped so the handler receives exactly the
//             arguments the schema prop passes. When a host passes both names,
//             the Svelte one wins and the schema name is ignored — not merged —
//             so a host migrating one prop at a time never gets a double call.
//
// @stable — follows semver.

import type { ComponentInstance, PropSpec, PropsOf } from "@ui-kit/core";

export type Schema = Record<string, PropSpec<unknown, readonly string[]>>;

/** What `defineComponent` returns, as far as an adapter needs to know. */
export interface ComponentFactory<Schema_ extends Schema, Api> {
  (props?: PropsOf<Schema_>): ComponentInstance<Schema_, Api>;
  readonly name: string;
  readonly props: Schema_;
}

/** A host prop name -> the schema prop it feeds. */
export type EventMap = Record<string, string>;

/** One wrapper's aliases, as the generated files declare them. */
export type EventPair = readonly [hostName: string, schemaName: string];

function isFunction(value: unknown): value is (...args: unknown[]) => unknown {
  return typeof value === "function";
}

/**
 * The props the instance sees.
 *
 * Every prop is read off the host's props object one key at a time (not spread),
 * so Svelte's reactivity sees exactly which prop changed. `undefined` is skipped
 * rather than forwarded: the schema's defaults are what an absent prop means, and
 * a host that clears a prop must get the default back, not `undefined`.
 *
 * `children` is special because a snippet is not a description: a function is
 * host content and is rendered into the content slot, while an array or a string
 * is the schema's own `children` list.
 */
export function instanceProps(
  factory: ComponentFactory<Schema, unknown>,
  given: Record<string, unknown>,
  events: readonly EventPair[],
  children: unknown,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(factory.props)) {
    if (key === "children") {
      if (children !== undefined && !isFunction(children)) {
        out["children"] = children;
      }
      continue;
    }
    const value = given[key];
    if (value !== undefined) {
      out[key] = value;
    }
  }
  for (const [hostName, schemaName] of events) {
    const handler = given[hostName];
    if (!isFunction(handler)) {
      continue;
    }
    // A fresh forwarder, so the component calls it with the schema prop's
    // arguments and a host function's own `this` or extra properties cannot
    // change how they arrive. The alias itself never reaches the instance.
    out[schemaName] = (...args: unknown[]) => handler(...args);
  }
  return out;
}

/** The snippet to render as host content, or `undefined` when none was passed. */
export function contentSnippet(children: unknown): (() => unknown) | undefined {
  return isFunction(children) ? (children as () => unknown) : undefined;
}
