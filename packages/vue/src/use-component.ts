// The Vue adapter: it owns the instance's lifetime and nothing else.
//
// A component instance already knows how to build and patch its own DOM, so the
// adapter's whole job is to
//
//   1. create one instance per mounted component,
//   2. hand its element to Vue to place (Vue never diffs the component's
//      internals — it renders one container and the instance fills it),
//   3. push prop changes into it with `update`,
//   4. dispose it on unmount.
//
// Two prop channels are translated, the same two the React adapter translates,
// because a translation the schema cannot describe would be a guess:
//
//   props    every schema prop is declared so Vue keeps it out of `attrs`.
//            An undeclared prop would be applied to the container element as an
//            HTML attribute (`label="Save"` on a div), which is both wrong and
//            a second, silently diverging copy of the props.
//
//   events   the schema names a callback the way the kit thinks about it
//            (`onPress`, `onCheckedChange`), while a Vue host reaches for the
//            DOM idiom (`onClick`, `onChange`). A wrapper declares the alias
//            (`events: { onClick: "onPress" }`) and the adapter feeds the alias
//            to the schema prop, wrapped so the handler receives exactly the
//            arguments the schema prop passes. When a host passes both names,
//            the Vue one wins and the schema name is ignored — not merged — so
//            a host migrating one prop at a time never gets a double call.
//
// A declared prop that is a function is *not* a Vue listener: Vue only treats
// `onX` as a listener when it is in `attrs`, so `onPress` reaches the
// instance as a callback prop and never as a DOM event handler.
//
// @stable — follows semver.

import { onBeforeUnmount, onMounted, ref, watchEffect } from "vue";
import type { Ref } from "vue";
import { flush } from "@ui-kit/core";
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

/** The event map as a component actually declared it.
 *
 * A call that passes no `events` option infers `EventMap` itself (TypeScript
 * falls back to a type parameter's constraint when there is nothing to infer
 * from), and a map with a string index would turn every prop into an alias. An
 * index signature therefore means "no aliases". */
export type NormalizedEvents<Events extends EventMap> = string extends keyof Events ? {} : Events;

/** The host prop names a wrapper accepts: the schema's props plus its aliases. */
export function acceptedProps(
  schema: Schema,
  events: readonly (readonly [string, string])[],
): string[] {
  return [...Object.keys(schema), ...events.map(([name]) => name)];
}

function isFunction(value: unknown): value is (...args: unknown[]) => unknown {
  return typeof value === "function";
}

/**
 * The props the instance sees: the schema's props with every event alias
 * replaced by a forwarding function and the alias itself removed.
 *
 * A fresh forwarder, not the host's function passed through: the component calls
 * it with the schema prop's arguments, and a host function that carries a `this`
 * or extra properties must not change how they arrive.
 */
export function instanceProps(
  given: Record<string, unknown>,
  events: readonly (readonly [string, string])[],
): Record<string, unknown> {
  let out: Record<string, unknown> | undefined;
  for (const [hostName, schemaName] of events) {
    const handler = (out ?? given)[hostName];
    if (!isFunction(handler)) {
      continue;
    }
    out = { ...(out ?? given) };
    out[schemaName] = (...args: unknown[]) => handler(...args);
    delete out[hostName];
  }
  return out ?? given;
}

/** What a mounted Vue component owns: the instance and its container. */
export interface Mounted<Instance> {
  readonly instance: Instance;
  /** The container Vue rendered; the instance's element goes inside it. */
  readonly host: Ref<HTMLElement | null>;
}

/**
 * Creates the instance once, keeps it for the component's lifetime, applies prop
 * changes and disposes on unmount.
 *
 * `given` is a getter, not a snapshot: props are read inside the effect, so Vue's
 * reactivity is what tells the adapter a prop changed. The instance gets its
 * initial props before the first render, which is what lets the component's
 * content slot exist in time for a teleport.
 */
export function useComponent<Schema_ extends Schema, Api>(
  factory: ComponentFactory<Schema_, Api>,
  given: () => Record<string, unknown>,
  events: readonly (readonly [string, string])[],
): Mounted<ComponentInstance<Schema_, Api>> {
  const instance = factory(instanceProps(given(), events) as PropsOf<Schema_>);
  const host = ref<HTMLElement | null>(null);

  watchEffect(() => {
    instance.update(instanceProps(given(), events) as PropsOf<Schema_>);
    // `update` only writes signals; the DOM follows on the next flush. Settling
    // it here means the element is already correct when a host measures layout
    // in its own mounted hook.
    flush();
  });

  onMounted(() => {
    const parent = host.value;
    if (parent !== null) {
      parent.replaceChildren(instance.element);
    }
  });

  onBeforeUnmount(() => instance.dispose());

  return { instance, host };
}
