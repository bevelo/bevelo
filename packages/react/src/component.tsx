// Turning a component definition into a React component.
//
// The rendered React tree is one empty container element the instance's element
// is placed inside. React therefore never diffs the component's internals: the
// instance patches its own DOM, and React decides where that DOM lives. It also
// means the same definition renders identically in the custom-element adapter,
// because neither adapter knows anything the component does not tell it.
//
// Placement happens in a layout effect, not during render: a ref is not set
// until after the render, and doing DOM work during render is what makes
// StrictMode double-renders observable.
//
// Two prop channels are translated, and only two, because a translation the
// schema cannot describe would be a guess:
//
//   children  components that take their content as a description list declare
//             `children: prop.list()`, and a React host writes JSX there. The
//             conversion lives in ./children; the adapter only decides *when* it
//             applies (the schema says the prop is a list) so every other prop
//             stays a pass-through and data props such as `items` keep working.
//
//             A component that renders a content slot (`instance.slots.content`)
//             is the better case: React children are **portalled** into that
//             element instead of converted, so a kit component can live inside a
//             kit component (<Button><Icon/></Button>) and React owns the nodes it
//             renders (their state survives re-renders). Description children keep
//             working: a Child[] tree a host passes is still converted and lands in
//             the component's description channel (after the slot), and a component
//             without a slot converts as before. The two channels are told apart by
//             shape: text, numbers and `{ tag }` descriptions are descriptions,
//             anything else (a React element, a fragment, an array of them) is React
//             content.
//
//   events    the schema names a callback the way the kit thinks about it
//             (`onPress`, `onCheckedChange`, `onValueChange`), while a React
//             host reaches for the DOM idiom (`onClick`, `onChange`). A component
//             declares that alias in its wrapper — `events: { onClick:
//             "onPress" }` — and the adapter feeds the alias to the schema prop.
//             The handler is wrapped, not merely renamed, so it receives exactly
//             the arguments the schema prop passes: `(event, details)` for a
//             button press, the next value for a checkbox. Its type is the schema
//             prop's type, so a handler authored for `onPress` type-checks as
//             `onClick` and vice versa.
//
//             When a host passes both names, the React one wins: it is the idiom
//             the host wrote, and a component cannot fire the same callback
//             twice. The schema name is then ignored — not merged — so a host
//             migrating a component one prop at a time never gets a double call.
//             The alias itself is not forwarded to the instance: it exists to be
//             translated, and a component that saw it would be reading a prop its
//             schema never declared.

import { createElement as reactCreateElement, useRef } from "react";
import { createPortal } from "react-dom";
import type { ReactElement, ReactNode } from "react";
import { flush } from "@ui-kit/core";
import type { Child, Description, PropsOf, PropSpec } from "@ui-kit/core";
import type { ComponentFactory } from "./use-component";
import { useComponent, useIsClient, useIsomorphicLayoutEffect } from "./use-component";
import { toChildren } from "./children";
import { descriptionNode } from "./describe";

type Schema = Record<string, PropSpec<unknown>>;

/** React prop name -> the schema prop it feeds. */
export type EventMap = Record<string, string>;

/**
 * The event map as a component actually declared it.
 *
 * A call that passes no `events` option infers `EventMap` itself (TypeScript
 * falls back to a type parameter's constraint when there is nothing to infer
 * from, not to its default), and a map with a string index would turn every prop
 * into an alias. An index signature therefore means "no aliases".
 */
type NormalizedEvents<Events extends EventMap> = string extends keyof Events ? {} : Events;

export interface ReactComponentOptions {
  /** The element React renders as the container. Defaults to "div". */
  container?: string;
  /**
   * Props whose value is a React function returning content, converted before the
   * component sees them.
   *
   * `children` is converted by the schema (a list means React nodes). A *callback*
   * prop that returns content cannot be detected that way — its schema says
   * `fn` — so the component that offers one declares the conversion here. The
   * converter receives the host's function and must return the function the
   * component expects (e.g. one whose result went through `toChildren`).
   */
  renderProps?: Record<string, (value: unknown) => unknown> | undefined;
}

type RefProp<Ref> =
  | { current: Ref | null }
  | ((value: Ref | null) => void)
  | null
  | undefined;

/**
 * The props a React host passes.
 *
 * A component whose `children` prop is a list takes React nodes there: JSX
 * elements, text, fragments, arrays, or a description list a host already
 * built. Every other prop is the schema's own type. A schema without a list
 * `children` prop keeps the schema's props as they are, so a stray children
 * attribute is not silently invented for components that render their own
 * content (slider, input, ...), and a data child prop stays opaque.
 *
 * The value type stands in for the runtime kind because `PropSpec`'s kind is
 * not carried in its type parameter: "a children prop whose value is an array"
 * is the same prop the adapter converts, and it is the only shape a host could
 * pass either way.
 */
type ReactPropsOf<Schema_ extends Schema> = Schema_ extends {
  children: PropSpec<infer Value>;
}
  ? Value extends readonly unknown[]
    ? Omit<PropsOf<Schema_>, "children"> & { children?: ReactNode | readonly Child[] }
    : PropsOf<Schema_>
  : PropsOf<Schema_>;

/**
 * The props for a component that offers a content-returning callback.
 *
 * A renderRow-style prop is typed in the schema as a function returning Child[];
 * a React host hands it a function returning ReactNode, and the declared converter
 * runs before the component sees it. The signature is deliberately permissive: the
 * adapter cannot know the argument list, only that the result is React content.
 */
type WidenedRenderProps<W extends string> = [W] extends [never]
  ? unknown
  : {
      // any[] rather than never[]: the adapter does not know a callback prop's
      // arguments, only that the host's result is React content.
      [K in W]?: ((...args: any[]) => ReactNode | readonly Child[]) | undefined;
    };

/** The value type a schema prop declares, or `never` when there is no such prop. */
type SchemaValue<Schema_ extends Schema, Name extends string> = Name extends keyof Schema_
  ? Schema_[Name] extends PropSpec<infer Value>
    ? Value
    : never
  : never;

/**
 * The React event props one wrapper adds.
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

/** Everything a host may pass: the schema's props, widened content, and aliases. */
type PublicPropsOf<
  Schema_ extends Schema,
  Events extends EventMap,
  Widened extends string,
> = Omit<ReactPropsOf<Schema_>, Widened> &
  WidenedRenderProps<Widened> &
  EventAliases<Schema_, Events>;

/** A wrapper's props, including the `ref` its adapter accepts. */
export type ComponentPropsOf<
  Schema_ extends Schema,
  Events extends EventMap,
  Widened extends string,
  Ref,
> = PublicPropsOf<Schema_, Events, Widened> & { ref?: RefProp<Ref> };

/**
 * What `createReactComponent` returns: a function component whose props a host
 * can also name.
 */
export interface ReactComponent<Props> {
  (props: Props): ReactElement;
  displayName: string;
}

/**
 * The props type of a wrapper, for a host that writes
 * `const props: ButtonProps = { label: "Save", onClick }`.
 *
 * It is derived from the component value, so the event map is written once (in
 * the wrapper's `createReactComponent` call) and the types follow it.
 */
export type PropsOfComponent<Component> = Component extends ReactComponent<infer Props>
  ? Props
  : never;

function isFunction(value: unknown): value is (...args: unknown[]) => unknown {
  return typeof value === "function";
}

function isDescription(value: unknown): value is Description {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { tag?: unknown }).tag === "string"
  );
}

/**
 * Whether children are the description channel (which the schema's list prop
 * takes) rather than React content.
 *
 * Text, numbers and descriptions are descriptions, and so is an array of them:
 * those convert exactly as they did before slots existed, and a host that already
 * builds Child[] keeps working. Anything else — a React element, a component, a
 * fragment, an array of those — is React content and is portalled when the
 * component offers a slot. The two are distinguished by shape because a React
 * element is not a description: it has a type, not a tag.
 */
function isDescriptionContent(node: unknown): boolean {
  if (node === null || node === undefined || typeof node === "boolean") {
    return true;
  }
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") {
    return true;
  }
  if (Array.isArray(node)) {
    return (node as readonly unknown[]).every(isDescriptionContent);
  }
  return isDescription(node);
}

/**
 * Wraps a component definition as a React component.
 *
 * `ref` receives the **instance** (or whatever `refValue` maps it to), not the
 * DOM node: the point of reaching for a ref here is the imperative api
 * (`.press()`, `.setValue()`, `.pending`), and `instance.element` is the node.
 */
export function createReactComponent<
  Schema_ extends Schema,
  Api,
  const Events extends EventMap = {},
  Ref = unknown,
  Widened extends string = never,
>(
  factory: ComponentFactory<Schema_, Api>,
  options: ReactComponentOptions & {
    /**
     * React event names mapped to the schema props they feed, e.g.
     * `{ onClick: "onPress" }`. Every target must be a prop the schema declares;
     * a mapped prop's type is the schema prop's type.
     */
    events?: (Events & { [K in keyof Events]: keyof Schema_ & string }) | undefined;
    renderProps?: { [K in Widened]: (value: unknown) => unknown } | undefined;
    refValue?: ((instance: { api: Api; element: HTMLElement }) => Ref) | undefined;
  } = {},
): ReactComponent<ComponentPropsOf<Schema_, Events, Widened, Ref>> {
  const container = options.container ?? "div";
  const refValue = options.refValue;
  const renderProps = (options.renderProps ?? {}) as Record<string, (value: unknown) => unknown>;
  const events = Object.entries(options.events ?? {}) as [reactName: string, schemaName: string][];
  // Read once: the schema is a property of the definition, not of a render.
  const schema = factory.props as Record<string, PropSpec<unknown> | undefined>;
  const convertsChildren = schema["children"]?.kind === "list";

  type PublicProps = ComponentPropsOf<Schema_, Events, Widened, Ref>;

  function Component(props: PublicProps) {
    // The public props are wider than the schema's only in `children`, the
    // event aliases and any declared render callback; the instance's props are
    // the schema's, so the shape is read back through it.
    const { ref, ...rest } = props as unknown as PropsOf<Schema_> & { ref?: RefProp<Ref> };
    const given = rest as Record<string, unknown>;
    const content = given["children"];
    // Which channel the content belongs to is decided by its shape, so the
    // instance can be created with the right props: descriptions convert as they
    // always did, React content is withheld here and portalled once the instance
    // has told us where its slot is (below).
    const descriptionChannel = content === undefined || isDescriptionContent(content);
    let translated: Record<string, unknown> | undefined;
    if (convertsChildren && content !== undefined) {
      translated = {
        ...given,
        children: descriptionChannel ? toChildren(content as ReactNode) : [],
      };
    }
    for (const [name, convert] of Object.entries(renderProps)) {
      const value = (translated ?? given)[name];
      if (value === undefined) {
        continue;
      }
      translated = { ...(translated ?? given), [name]: convert(value) };
    }
    for (const [reactName, schemaName] of events) {
      const current = translated ?? given;
      const handler = current[reactName];
      if (!isFunction(handler)) {
        continue;
      }
      const next: Record<string, unknown> = { ...current };
      // A fresh forwarder, not the host's function passed through: the component
      // calls it with the schema prop's arguments, and a host function that also
      // carries a `this` or extra properties must not change how they arrive.
      next[schemaName] = (...args: unknown[]) => handler(...args);
      // The alias fed the schema prop; forwarding it too would put a prop the
      // schema never declared on the instance.
      delete next[reactName];
      translated = next;
    }
    const instanceProps: PropsOf<Schema_> = (translated ?? given) as unknown as PropsOf<Schema_>;
    const instance = useComponent(factory, instanceProps);
    // False during a server render and during hydration's first pass. Nothing of
    // the host's content is built there: the server has no component to put it in,
    // and React's server renderer cannot render a portal at all.
    const isClient = useIsClient();
    const host = useRef<HTMLDivElement | null>(null);

    // A content slot is the component's own DOM, created by the first patch, so
    // it is already there on this render. React content goes into it as a portal,
    // which is what lets kit components nest and React keep ownership (and state)
    // of the nodes it renders. Description content took the description channel
    // above. A component with no slot keeps today's behaviour and refuses content
    // it cannot convert, with ./children's message.
    //
    // On the server (and in the pass React hydrates with) there is no instance,
    // so the component's initial description is rendered as React elements: real
    // markup in the response, and the same markup React hydrates against. It is a
    // one-commit stand-in — the layout effect below replaces it with the live
    // element as soon as the component exists.
    const slot = instance?.slots?.content;
    const portalled =
      isClient && convertsChildren && !descriptionChannel && content !== undefined && slot !== undefined
        ? createPortal(content as ReactNode, slot)
        : undefined;

    // A component with no slot keeps today's behaviour: React content is
    // converted to descriptions. That decision needs the instance (the slot is
    // what tells the two cases apart) while the props had to be handed to
    // useComponent before the instance existed, so the conversion is applied
    // from the first layout effect, after useComponent's own update. It throws
    // here, during render, for content the description channel refuses.
    const converted =
      isClient && convertsChildren && !descriptionChannel && content !== undefined && slot === undefined
        ? toChildren(content as ReactNode)
        : undefined;
    useIsomorphicLayoutEffect(() => {
      if (converted === undefined || instance === undefined) {
        return;
      }
      instance.update({ ...instanceProps, children: converted } as PropsOf<Schema_>);
      flush();
    });

    // Place the element into React's container, and re-place it only if the
    // container node itself changed. A component whose root is portalled has
    // already been placed under the platform's layer root by the renderer:
    // moving it here would take it out of that root and defeat the portal
    // (an ancestor's overflow could clip it again), so an element that already
    // has a parent is left where the renderer put it.
    useIsomorphicLayoutEffect(() => {
      const parent = host.current;
      const element = instance?.element;
      if (!parent || element === undefined || element.parentElement !== null) {
        return;
      }
      parent.replaceChildren(element);
    });

    useIsomorphicLayoutEffect(() => {
      if (!ref || instance === undefined) {
        return;
      }
      const value = refValue ? refValue(instance) : ((instance as unknown) as Ref);
      if (typeof ref === "function") {
        ref(value);
        return () => ref(null);
      }
      ref.current = value;
      return () => {
        ref.current = null;
      };
    });

    // The described pass is synchronous and throwaway: `describe` runs setup and
    // `view` once, the description is plain data after that, and the scope is
    // released immediately so nothing it created outlives this render.
    let described: ReactNode | undefined;
    if (!isClient) {
      const pass = factory.describe(instanceProps);
      try {
        described = descriptionNode(pass.description);
      } finally {
        pass.dispose();
      }
    }

    return reactCreateElement(container, { ref: host }, isClient ? portalled : described);
  }

  Component.displayName = factory.name;
  return Component;
}
