// Turning a component definition into a Solid component.
//
// The rendered Solid tree is one empty container element the instance's element
// is placed inside. Solid therefore never diffs the component's internals: the
// instance patches its own DOM, and Solid decides where that DOM lives. The
// component itself never learns which framework placed it.
//
// Two prop channels are translated, the same two the React adapter translates:
//
//   children  a component that renders a content slot (`instance.slots.content`)
//             gets Solid's children **portalled** into that element with
//             `<Portal mount={slot}>`. Solid keeps ownership of the nodes it
//             created (their signals and effects keep running), which is what
//             makes `<Button><Icon /></Button>` compose with real components
//             instead of a copied description tree. Description children
//             (`Child[]`, the schema's own prop) still take the prop channel for
//             components that have no slot.
//
//   events    the schema names a callback the way the kit thinks about it
//             (`onPress`, `onCheckedChange`), while a Solid host reaches for the
//             DOM idiom (`onClick`, `onChange`). A wrapper declares the alias
//             (`events: { onClick: "onPress" }`) and the adapter feeds the alias
//             to the schema prop, wrapped so the handler receives exactly the
//             arguments the schema prop passes. When a host passes both names,
//             the Solid one wins and the schema name is ignored — not merged —
//             so a host migrating one prop at a time never gets a double call.
//
// The instance is created in the component body, not in `onMount`: the factory
// builds its DOM and fills `slots` synchronously, so the portal target is known
// when the render function returns. `onMount` then places the element; a Portal
// cannot be one render late.
//
// @stable — follows semver.

import { createEffect, onCleanup, onMount } from "solid-js";
import type { JSX } from "solid-js";
import { Portal } from "solid-js/web";
import { flush } from "@ui-kit/core";
import type { Child, ComponentInstance, PropSpec, PropsOf } from "@ui-kit/core";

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

/** The value type a schema prop declares, or `never` when there is no such prop. */
type SchemaValue<Schema_ extends Schema, Name extends string> = Name extends keyof Schema_
  ? Schema_[Name] extends PropSpec<infer Value>
    ? Value
    : never
  : never;

/**
 * The Solid event props one wrapper adds.
 *
 * The alias is optional and typed as the schema prop it feeds, so
 * `ButtonProps["onClick"]` and `ButtonProps["onPress"]` are the same type: a
 * host can write either name and a handler authored for one type-checks for the
 * other.
 */
type EventAliases<Schema_ extends Schema, Events extends EventMap> = {
  [K in keyof NormalizedEvents<Events>]?: SchemaValue<
    Schema_,
    NormalizedEvents<Events>[K] & string
  >;
};

/**
 * The props a Solid host passes.
 *
 * A component whose `children` prop is a list takes Solid nodes there: JSX
 * elements, text, fragments, arrays, or a description list a host already built.
 * The value type stands in for the runtime kind because `PropSpec`'s kind is not
 * carried in its type parameter: "a children prop whose value is an array" is the
 * same prop the adapter portals, and it is the only shape a host could pass
 * either way.
 */
type SolidPropsOf<Schema_ extends Schema> = Schema_ extends {
  children: PropSpec<infer Value>;
}
  ? Value extends readonly unknown[]
    ? Omit<PropsOf<Schema_>, "children"> & { children?: JSX.Element | readonly Child[] }
    : PropsOf<Schema_>
  : PropsOf<Schema_>;

/** Everything a host may pass: the schema's props plus the event aliases. */
export type PublicPropsOf<Schema_ extends Schema, Events extends EventMap> = SolidPropsOf<Schema_> &
  EventAliases<Schema_, Events>;

/**
 * What `createSolidComponent` returns: a function component plus the phantom
 * field that carries its props type (a Solid component's return type says
 * nothing about its props, so the adapter records the one it computed).
 */
export interface SolidComponent<Props> {
  (props: Props): JSX.Element;
  readonly __props?: Props;
}

/**
 * The props type of a wrapper, for a host that writes
 * `const props: ButtonProps = { label: "Save", onClick }`.
 *
 * It is derived from the component value, so the event map is written once (in
 * the wrapper's `createSolidComponent` call) and the types follow it.
 */
export type PropsOfComponent<Component> = Component extends {
  readonly __props?: infer Props;
}
  ? Props
  : never;

function isFunction(value: unknown): value is (...args: unknown[]) => unknown {
  return typeof value === "function";
}

/** The props the instance sees, with aliases replaced by forwarding functions. */
function instanceProps(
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

/** The name Solid devtools and warnings show, from the definition's name. */
function displayName(name: string): string {
  return name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

/**
 * Wraps a component definition as a Solid component.
 *
 * Every schema prop is read off the props proxy rather than spread, so Solid's
 * fine-grained tracking sees which prop changed: the update effect subscribes to
 * the props the schema declares plus the aliases, and nothing else.
 */
export function createSolidComponent<
  Schema_ extends Schema,
  Api,
  const Events extends EventMap = {},
>(
  factory: ComponentFactory<Schema_, Api>,
  options: {
    /** The element Solid renders as the container. Defaults to "div". */
    container?: string;
    /**
     * Solid event names mapped to the schema props they feed, e.g.
     * `{ onClick: "onPress" }`. Every target must be a prop the schema declares.
     */
    events?: (Events & { [K in keyof Events]: keyof Schema_ & string }) | undefined;
  } = {},
): SolidComponent<PublicPropsOf<Schema_, Events>> {
  const container = options.container ?? "div";
  const events = Object.entries(options.events ?? {}) as [hostName: string, schemaName: string][];
  const schema = factory.props as Schema;
  const schemaNames = Object.keys(schema);
  const aliasNames = events.map(([name]) => name);
  const convertsChildren = schema["children"]?.kind === "list";
  const name = displayName(factory.name);

  function Component(given: Record<string, unknown>): JSX.Element {
    // Reading each accepted prop here is what subscribes the update effect to
    // it: a `{...given}` spread would read every key once and Solid could not
    // tell which prop a re-render came from.
    const snapshot = (): Record<string, unknown> => {
      const out: Record<string, unknown> = {};
      for (const key of schemaNames) {
        out[key] = given[key];
      }
      for (const key of aliasNames) {
        out[key] = given[key];
      }
      return out;
    };

    const instance = factory(instanceProps(snapshot(), events) as PropsOf<Schema_>);
    const slot = instance.slots?.["content"];
    let host!: HTMLDivElement;

    createEffect(() => {
      instance.update(instanceProps(snapshot(), events) as PropsOf<Schema_>);
      // `update` only writes signals; the DOM follows on the next flush. Settling
      // it here means the element is already correct when a host measures layout
      // in its own effect.
      flush();
    });

    onMount(() => {
      host.replaceChildren(instance.element);
    });

    onCleanup(() => instance.dispose());

    // Host content goes into the component's own slot element through a portal:
    // Solid owns the nodes, the instance owns the element they live in. A
    // component without a slot has nowhere to put children Solid made, so they
    // are not rendered there (description children still use the prop channel).
    // A description array is the schema's own channel, not host nodes: passing it
    // to the portal would make Solid render objects. It stays on the prop channel.
    const isDescriptionChildren = (value: unknown): boolean =>
      Array.isArray(value) &&
      value.every(
        (child) =>
          typeof child === "string" ||
          typeof child === "number" ||
          (child !== null &&
            typeof child === "object" &&
            ("tag" in (child as Record<string, unknown>) || "node" in (child as Record<string, unknown>))),
      );

    const content = (): JSX.Element | undefined =>
      convertsChildren && slot !== undefined && !isDescriptionChildren(given["children"])
        ? (given["children"] as JSX.Element)
        : undefined;

    return (
      <div ref={host} data-ui-kit-container>
        {slot !== undefined && convertsChildren ? <Portal mount={slot}>{content()}</Portal> : null}
      </div>
    );
  }

  Object.defineProperty(Component, "name", { value: name, configurable: true });
  return Component as unknown as SolidComponent<PublicPropsOf<Schema_, Events>>;
}