// Turning a component definition into a Vue component.
//
// The rendered Vue tree is one empty container element the instance's element is
// placed inside. Vue therefore never diffs the component's internals: the
// instance patches its own DOM, and Vue decides where that DOM lives. It also
// means the same definition renders identically in every other adapter, because
// no adapter knows anything the component does not tell it.
//
// The second channel is the content slot. A component that renders
// `instance.slots.content` offers a place for host content; a Vue host writes
// `<Button><Icon /></Button>` and the slot children are **teleported** into that
// element. Teleport, not adoption: Vue keeps owning the nodes it rendered (their
// state and reactivity survive), and the kit component's own DOM — the slot
// element included — is what the instance patches. A host that passes description
// children (`Child[]`, the schema's `children` prop) keeps working: descriptions
// take the prop channel, exactly as they did before slots existed.
//
// The slot element exists before the first render because the instance is
// created in `setup`, not in `onMounted`: the factory builds its DOM and fills
// `slots` synchronously, so the teleport target is known when the render
// function runs. That ordering is what makes a real slot possible at all — a
// teleport cannot be one render late.
//
// @stable — follows semver.

import { Teleport, defineComponent, h } from "vue";
import type { Component, VNode } from "vue";
import type { PropSpec, PropsOf } from "@ui-kit/core";
import type { ComponentFactory, EventMap, NormalizedEvents, Schema } from "./use-component";
import { acceptedProps, useComponent } from "./use-component";

export interface VueComponentOptions {
  /** The element Vue renders as the container. Defaults to "div". */
  container?: string;
}

/** The value type a schema prop declares, or `never` when there is no such prop. */
type SchemaValue<Schema_ extends Schema, Name extends string> = Name extends keyof Schema_
  ? Schema_[Name] extends PropSpec<infer Value>
    ? Value
    : never
  : never;

/**
 * The Vue event props one wrapper adds.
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

/** Everything a host may pass: the schema's props plus the event aliases. */
export type PublicPropsOf<Schema_ extends Schema, Events extends EventMap> = PropsOf<Schema_> &
  EventAliases<Schema_, Events>;

/**
 * What `createVueComponent` returns: a Vue component a host can mount, plus the
 * phantom field that carries its props type (Vue has no props type to read off a
 * component value, so the adapter records the one it computed).
 */
export type VueComponent<Props> = Component & { readonly __props?: Props };

/**
 * The props type of a wrapper, for a host that writes
 * `const props: ButtonProps = { label: "Save", onClick }`.
 *
 * It is derived from the component value, so the event map is written once (in
 * the wrapper's `createVueComponent` call) and the types follow it.
 */
export type PropsOfComponent<Component_> = Component_ extends {
  readonly __props?: infer Props;
}
  ? Props
  : never;

/** The name Vue devtools and warnings show, from the definition's name. */
function displayName(name: string): string {
  return name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

/**
 * Wraps a component definition as a Vue component.
 *
 * Every schema prop is declared with `type: null`. The declaration is not there
 * to validate — the schema already owns defaults and the component owns
 * behaviour — it is there to keep the prop out of `attrs`, where Vue would
 * write it onto the container as an HTML attribute. `type: null` tells Vue "any
 * value, no coercion", so a boolean prop is not cast to false when absent and a
 * function prop is not mistaken for a listener.
 */
export function createVueComponent<
  Schema_ extends Schema,
  Api,
  const Events extends EventMap = {},
>(
  factory: ComponentFactory<Schema_, Api>,
  options: VueComponentOptions & {
    /**
     * Vue event names mapped to the schema props they feed, e.g.
     * `{ onClick: "onPress" }`. Every target must be a prop the schema declares.
     */
    events?: (Events & { [K in keyof Events]: keyof Schema_ & string }) | undefined;
  } = {},
): VueComponent<PublicPropsOf<Schema_, Events>> {
  const container = options.container ?? "div";
  const events = Object.entries(options.events ?? {}) as [hostName: string, schemaName: string][];
  const schema = factory.props as Schema;
  // `type: null` is Vue's "any value, no coercion": the shape only has to keep
  // the prop out of `attrs`, which is what declaring it does.
  const declarations: Record<string, { type: null }> = {};
  for (const name of acceptedProps(schema, events)) {
    declarations[name] = { type: null };
  }

  const component = defineComponent({
    name: displayName(factory.name),
    // Props are declared above and the container is the only thing Vue renders;
    // letting Vue forward the remaining attrs would write host props onto the
    // container as attributes, which is the second copy this adapter avoids.
    inheritAttrs: false,
    props: declarations,
    setup(props, { slots }) {
      const { instance, host } = useComponent(
        factory,
        () => props as unknown as Record<string, unknown>,
        events,
      );

      // `content` is the named slot a host may target explicitly; `default` is
      // what `<Button>...</Button>` fills. A component that renders a content
      // slot gets Vue's nodes teleported into it; a component that does not
      // offers no place for them, so they are not rendered at all rather than
      // landing somewhere the component does not own.
      const content = (slots["content"] ?? slots["default"]) as (() => VNode[]) | undefined;
      const slot = instance.slots?.["content"];

      return () => {
        if (content !== undefined && slot !== undefined) {
          return h(container, { ref: host, "data-ui-kit-container": "" }, [
            h(Teleport, { to: slot }, content()),
          ]);
        }
        return h(container, { ref: host, "data-ui-kit-container": "" });
      };
    },
  });

  return component as unknown as VueComponent<PublicPropsOf<Schema_, Events>>;
}