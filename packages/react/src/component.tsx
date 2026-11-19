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
// Three prop channels are translated, and only three, because a translation the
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
//   slots     a component whose schema declares list props other than `children`
//             (a card's `action`, an item's `leading`) can name them in `slots`
//             and have them filled by React nodes instead of converted text. The
//             core component renders the part and records its element on
//             `instance.slots[<prop>]` (`propSlot`), and the adapter portals the
//             host's nodes into it: a slot is a node the description hands over,
//             while `children` is a tree the renderer patches, which is why an
//             element a slot accepts is still refused as content (./children).
//             Without the declaration the prop keeps its description-only type
//             and its conversion.
//
//   events    the schema names its events the way the DOM does (`onClick`,
//             `onChange`, `onInput`), so there is usually nothing to translate:
//             a React host writes the schema prop and the adapter forwards it.
//             The names the kit used before (`onPress`, `onCheckedChange`) are
//             alias props the definition declares (see @ui-kit/core's
//             event-names), and the map that feeds them to the canonical prop
//             comes from that declaration via `eventMapFor` — not from a second
//             list in this package, so a new alias never needs an adapter change.
//             The handler is wrapped, not merely renamed, so it receives exactly
//             the arguments the schema prop passes: `(event, details)` for a
//             button press, the next value for a checkbox.
//
//             When a host passes both names, the canonical one wins: it is the
//             prop the schema declares and the one core resolves, and a component
//             cannot fire the same callback twice. The alias is then ignored — not
//             merged — so a host migrating a component one prop at a time never
//             gets a double call. The alias itself is not forwarded to the
//             instance: it exists to be translated, and a component that saw it
//             would be reading a prop its schema declared only as a convenience.
//
// @stable — follows semver.

import { createElement as reactCreateElement, useId, useRef } from "react";
import { createPortal } from "react-dom";
import type { ReactElement, ReactNode } from "react";
import { eventMapFor, flush } from "@ui-kit/core";
import type {
  Child,
  ComponentInstance,
  Described,
  Description,
  IdOptions,
  PropsOf,
  PropSpec,
} from "@ui-kit/core";
import type { ComponentFactory } from "./use-component";
import { useComponent, useIsClient, useIsomorphicLayoutEffect } from "./use-component";
import { toChildren } from "./children";
import { descriptionNode } from "./describe";
import { SLOT_MARKER, slotChannel, useSlotPortals } from "./slot";
import type { SlotContent } from "./slot";
import { renderElement, usePrimitivePart } from "./primitive";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

type Schema = Record<string, PropSpec<unknown, readonly string[]>>;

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
   * Render the component's own root element instead of wrapping it in a
   * container.
   *
   * The default wrapper renders `<div><button>…</button></div>`: React owns the
   * container, the component patches the element inside it. That is what lets
   * the same definition render in the web adapter, but it costs a node — and a
   * node is not free in three places:
   *
   * - **Inline content.** `<p>` cannot contain a `div`, so a kit component in a
   *   paragraph is invalid HTML and fails hydration. A `kbd`, an inline mention
   *   or a chip inside prose needs this.
   * - **Selector reach.** A stylesheet selecting the component's root has to
   *   pass through the container, and a host's `className` lands on the
   *   container rather than the element the component made.
   * - **Layout participation.** A flex or grid child is the container, not the
   *   component, so `gap`, `align-self` and `grid-area` reason about the wrong
   *   box.
   *
   * With `element: "direct"` React renders the component's root tag itself, with
   * the component's attributes, listeners and a ref to the live element. The
   * instance still exists and still owns its behaviour; what changes is who
   * creates the element in the commit. Two consequences are real and documented:
   *
   * - A portal-rooted component (dialog, menu, popover) puts its panel under the
   *   platform's layer root, which React does not own. A direct wrapper renders
   *   its root element in place and the panel still portals, so the two agree;
   *   but a component whose *root* is portalled cannot be direct, because React
   *   would be asked to render a node the renderer moved.
   * - Content slots are filled by portals into elements the component created.
   *   A direct wrapper does not create those elements, so `children` reaches the
   *   component as descriptions (see `convertsChildren`), not as React nodes.
   */
  element?: "container" | "direct";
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
  /**
   * Forward the host's own channels — `className`, `style` and `data-*` — onto
   * the component's root element, and accept them in the wrapper's props type.
   *
   * Off by default. A generated wrapper places an element the component owns,
   * and the kit styles it through attributes; a wrapper that opts in says the
   * host may reach that same element with its own hook, which is what the
   * structural primitives (and anything a host composes into a page) needs. A
   * class joins rather than replaces, an attribute is written like any other,
   * and a style property is set beside whatever the component writes inline.
   */
  channels?: boolean;
}

type RefProp<Ref> =
  | { current: Ref | null }
  | ((value: Ref | null) => void)
  | null
  | undefined;

/**
 * The host's own channels: the three hooks a host reaches for when the kit's
 * attributes are not the whole story.
 *
 * They are a wrapper opt-in because forwarding them is a promise about the
 * element: `className` joins the component's classes (the kit writes none, but
 * a host may nest two of its own), `data-*` becomes an attribute a stylesheet
 * can select exactly like the kit's own, and `style` is applied property by
 * property so a component's inline extent (a sheet's height, a slider's
 * position) survives the host's override instead of being erased.
 */
export interface HostChannels {
  className?: string | undefined;
  style?: Readonly<Record<string, string | number>> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}

/** What a wrapper's props gain when it opts into the host's channels. */
export type ChannelsOf<Channels extends boolean> = Channels extends true ? HostChannels : {};

/** What one element already carries from its host, so a removed channel goes. */
interface AppliedChannels {
  attributes: Set<string>;
  classes: Set<string>;
  styles: Set<string>;
}

const appliedChannels = new WeakMap<HTMLElement, AppliedChannels>();

function appliedOn(element: HTMLElement): AppliedChannels {
  let state = appliedChannels.get(element);
  if (state === undefined) {
    state = { attributes: new Set(), classes: new Set(), styles: new Set() };
    appliedChannels.set(element, state);
  }
  return state;
}

/** A React style key as the CSS property it names. */
function cssName(property: string): string {
  if (property.startsWith("--")) {
    return property;
  }
  return property.replace(/[A-Z]/gu, (letter) => "-" + letter.toLowerCase());
}

/**
 * The host's channels as React props, for the direct path.
 *
 * `applyChannels` writes attributes onto an element after commit because the
 * default path's element belongs to the instance. On the direct path React owns
 * the element, so the same channels have to arrive as props and let React be
 * the only writer. The rules are otherwise the ones `applyChannels` documents:
 * `data-*` and `aria-*` pass through (a `true` value becomes the empty string a
 * boolean attribute reads as), `className` is a string React writes verbatim, and
 * `style` is an object React applies property by property so a component's own
 * inline values survive where the host did not override them.
 *
 * The difference that matters: `applyChannels` diffs against what it wrote on the
 * previous render so a dropped prop is removed. React does that itself — an
 * attribute it no longer receives is removed — so there is no bookkeeping here.
 */
export function hostChannelProps(channels: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(channels)) {
    if (value === undefined || value === false) {
      continue;
    }
    if (name === "className") {
      if (typeof value === "string") {
        props["className"] = value;
      }
      continue;
    }
    if (name === "style") {
      if (typeof value === "object" && value !== null) {
        props["style"] = value;
      }
      continue;
    }
    if (name.startsWith("data-") || name.startsWith("aria-")) {
      props[name] = value === true ? "" : value;
    }
  }
  return props;
}

/**
 * Writes the host's channels onto the component's root element.
 *
 * Every channel is diffed against what the previous render wrote, so a value the
 * host stopped passing is removed rather than left behind: a class that stays
 * after its prop is gone is the "why is this still styled" bug.
 */
function applyChannels(element: HTMLElement, channels: Readonly<Record<string, unknown>>): void {
  const state = appliedOn(element);

  const attributes = new Set<string>();
  for (const [name, value] of Object.entries(channels)) {
    if (name === "className" || name === "style" || value === undefined || value === false) {
      continue;
    }
    if (!name.startsWith("data-") && !name.startsWith("aria-")) {
      continue;
    }
    attributes.add(name);
    element.setAttribute(name, value === true ? "" : String(value));
  }
  for (const name of state.attributes) {
    if (!attributes.has(name)) {
      element.removeAttribute(name);
    }
  }
  state.attributes = attributes;

  const classes = new Set<string>();
  const className = channels["className"];
  if (typeof className === "string") {
    for (const token of className.split(/\s+/u)) {
      if (token !== "") {
        classes.add(token);
      }
    }
  }
  for (const token of state.classes) {
    if (!classes.has(token)) {
      element.classList.remove(token);
    }
  }
  for (const token of classes) {
    element.classList.add(token);
  }
  state.classes = classes;

  const styles = new Set<string>();
  const style = channels["style"];
  if (typeof style === "object" && style !== null) {
    for (const [property, value] of Object.entries(style)) {
      styles.add(property);
      element.style.setProperty(cssName(property), String(value));
    }
  }
  for (const property of state.styles) {
    if (!styles.has(property)) {
      element.style.removeProperty(cssName(property));
    }
  }
  state.styles = styles;
}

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
 * What a named slot prop accepts: React nodes to portal into the slot's element,
 * or the description children the prop took before slots existed.
 *
 * Both are one value because the prop is one prop; which it is decides the
 * channel, and a value that is both is refused (./slot's `slotChannel`).
 */
export type SlotValue = ReactNode | readonly Child[];

/**
 * The props a component's named slots widen.
 *
 * A slot prop's schema type is a description list; a React host writes JSX there
 * and the adapter portals it, so the declared names widen to `SlotValue`. Every
 * other prop keeps its schema type, and a component that names no slots widens
 * nothing.
 */
type SlotPropsOf<Schema_ extends Schema, SlotNames extends readonly string[]> = {
  [K in SlotNames[number] & keyof Schema_]?: SlotValue | undefined;
};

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
  ? Schema_[Name] extends PropSpec<infer Value, infer _Aliases>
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

/**
 * The render escape hatch every wrapper offers.
 *
 * A host that wants to own the DOM writes a function of the component's state and
 * the props to spread instead of letting the wrapper place the component's
 * element. The props are the primitive layer's PartElementProps: the kit's root
 * attributes (ARIA, data-state) and listeners translated to React prop names,
 * plus a ref. The behaviour is still the kit's - the host changes the tag, not
 * the component.
 *
 * Typed as one shape for every component because the tag is the host's choice;
 * PrimitiveState is the documented snapshot a render function reads.
 */
export interface RenderableProps {
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
}

/** Everything a host may pass: the schema's props, widened content, aliases, render. */
type PublicPropsOf<
  Schema_ extends Schema,
  Events extends EventMap,
  Widened extends string,
  SlotNames extends readonly string[] = readonly [],
> = Omit<ReactPropsOf<Schema_>, Widened | (SlotNames[number] & string)> &
  WidenedRenderProps<Widened> &
  SlotPropsOf<Schema_, SlotNames> &
  EventAliases<Schema_, Events> &
  RenderableProps;

/** A wrapper's props, including the `ref` its adapter accepts. */
export type ComponentPropsOf<
  Schema_ extends Schema,
  Events extends EventMap,
  Widened extends string,
  Ref,
  SlotNames extends readonly string[] = readonly [],
> = PublicPropsOf<Schema_, Events, Widened, SlotNames> & { ref?: RefProp<Ref> };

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

/**
 * The id seed for one instance: React's own `useId()`, cut down to the
 * characters an HTML id may carry.
 *
 * Why the adapter seeds at all. Core builds a component's generated ids from a
 * counter that starts fresh per pass (see @ui-kit/core's `describe`), so the
 * server render and the hydration pass after it agree on every id — but two
 * instances of the same component in one document would both be
 * `ui-kit-dialog-1`. `useId()` is the one value that is both stable across those
 * two renders and different for every instance in the document, so it is handed
 * to core as the seed every generated id is built from. A host's own `id` still
 * wins wherever the component takes one.
 *
 * React 19 returns `«R1»`. The guillemets are not valid in an id and the rest is
 * alphanumeric, so dropping them keeps the value unique and leaves a readable
 * `ui-kit-dialog-R1`.
 */
function useIdSeed(): string {
  return useId().replace(/[^a-zA-Z0-9_-]/gu, "");
}

/** A factory that also takes the id seed its pass should use. */
type SeededFactory<Schema_ extends Schema, Api> = ComponentFactory<Schema_, Api> & {
  (props?: PropsOf<Schema_>, options?: IdOptions): ComponentInstance<Schema_, Api>;
  describe(props?: PropsOf<Schema_>, options?: IdOptions): Described<Api>;
};

/**
 * The factory bound to one instance's id seed.
 *
 * The seed cannot ride in on a prop: it is not something the host passes, and
 * inventing an `id` for a component the host left unnamed would put an id
 * attribute in the markup that the component never asked for. So it travels
 * through the one call that creates ids — `create` and `describe` take it as an
 * option — and the two hooks that can make those calls (`useComponent`, and
 * `usePrimitivePart` for a render-prop wrapper's described pass) get this bound
 * factory instead of the definition.
 *
 * A fresh function per render is deliberate: the seed belongs to the render, and
 * those hooks only call the factory when they create or describe an instance, so
 * nothing compares its identity.
 */
function factoryWithIdSeed<Schema_ extends Schema, Api>(
  factory: SeededFactory<Schema_, Api>,
  idSeed: string,
): ComponentFactory<Schema_, Api> {
  const options: IdOptions = { idSeed };
  const bound = (props: PropsOf<Schema_> = {}): ComponentInstance<Schema_, Api> =>
    factory(props, options);
  // `name` is read-only on a function, and diagnostics read it from the factory.
  Object.defineProperty(bound, "name", { value: factory.name });
  return Object.assign(bound, {
    props: factory.props,
    describe: (props: PropsOf<Schema_> = {}): Described<Api> => factory.describe(props, options),
  });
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
  const Channels extends boolean = false,
  const SlotNames extends readonly string[] = readonly [],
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
    channels?: Channels | undefined;
    /**
     * The list props that are named slots: a card's `action` and `footer`, an
     * item's `leading` and `trailing`. Each must be a description-list prop the
     * core component records on `instance.slots` (see @ui-kit/core's `propSlot`).
     *
     * A named slot accepts React elements, which the adapter portals into the
     * element the component rendered, as well as the description children it took
     * before. `children` is not a slot: it is converted (or portalled into the
     * content slot) and needs no declaration.
     */
    slots?: SlotNames | undefined;
  } = {},
): ReactComponent<
  ComponentPropsOf<Schema_, Events, Widened, Ref, SlotNames> & ChannelsOf<Channels>
> {
  const container = options.container ?? "div";
  // `direct` asks React to render the component's root element instead of a
  // container holding it. It is read once here: a wrapper cannot switch mode on
  // a mounted component, because the two paths own different nodes.
  const direct = options.element === "direct";
  const refValue = options.refValue;
  const renderProps = (options.renderProps ?? {}) as Record<string, (value: unknown) => unknown>;
  // Read once: the schema is a property of the definition, not of a render.
  const schema = factory.props as Record<string, PropSpec<unknown, readonly string[]> | undefined>;
  // The alias pairs the definition declares, as alias -> canonical prop. It comes
  // from core's schema and its event-name table, so a new alias needs no change
  // here (see the header's events paragraph).
  const derived = eventMapFor(schema);
  // A wrapper may still declare a map of its own for a name the schema does not
  // derive; a pair the schema already derives is not declared twice.
  const events: [reactName: string, schemaName: string][] = [];
  for (const [reactName, schemaName] of Object.entries(options.events ?? {}) as [string, string][]) {
    if (derived[schemaName] === reactName) {
      continue;
    }
    events.push([reactName, schemaName]);
  }
  events.push(...(Object.entries(derived) as [string, string][]));
  const convertsChildren = schema["children"]?.kind === "list";
  // The named slots this wrapper declared, validated once at definition time: a
  // name that is not a list prop could never reach a node, and `children` is the
  // content channel rather than a slot.
  const slotNames: readonly string[] = options.slots ?? [];
  for (const name of slotNames) {
    const spec = schema[name];
    if (spec === undefined) {
      throw new Error(`${factory.name}: "${name}" is not a prop, so it cannot be a named slot.`);
    }
    if (name === "children") {
      throw new Error(
        `${factory.name}: "children" is the content channel, not a named slot: React nodes there are portalled into the content slot (or converted), and need no declaration.`,
      );
    }
    if (spec.kind !== "list") {
      throw new Error(
        `${factory.name}: the "${name}" prop is a ${spec.kind}, not a description list, so it has no slot element to fill.`,
      );
    }
  }

  type PublicProps = ComponentPropsOf<Schema_, Events, Widened, Ref, SlotNames>;

  /** What a public props object becomes for the instance. */
  interface TranslatedProps {
    readonly ref: RefProp<Ref> | undefined;
    readonly content: unknown;
    readonly descriptionChannel: boolean;
    readonly instanceProps: PropsOf<Schema_>;
    /** The React nodes to portal into named slots, one entry per filled slot. */
    readonly slotContent: readonly SlotContent[];
  }

  /**
   * The two prop channels the adapter translates, shared by both render paths so
   * a default render and a render-prop render see the same instance props.
   *
   * The public props are wider than the schema's only in `children`, the event
   * aliases and any declared render callback; the instance's props are the
   * schema's, so the shape is read back through it.
   */
  function translate(props: PublicProps): TranslatedProps {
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
    // A declared named slot: React elements are withheld here and portalled into
    // the part's element (below), description children convert exactly as they
    // always did, and a value that is both is refused by `slotChannel`.
    const slotContent: SlotContent[] = [];
    for (const name of slotNames) {
      const value = given[name];
      if (value === undefined || value === null) {
        continue;
      }
      const current = translated ?? given;
      if (slotChannel(name, value) === "react") {
        slotContent.push({ name, content: value as ReactNode });
        // An empty child is what keeps the component rendering the part the
        // portal lives in; the nodes themselves are mounted by React.
        translated = { ...current, [name]: [SLOT_MARKER] };
      } else {
        translated = { ...current, [name]: toChildren(value as ReactNode) };
      }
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
      // Both names passed: the canonical prop is the one the definition declared
      // and core resolves, so the alias must not overwrite it. One call per
      // gesture, and the name the host actually wrote wins.
      if (isFunction(current[schemaName])) {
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
    return {
      ref,
      content,
      descriptionChannel,
      instanceProps: (translated ?? given) as unknown as PropsOf<Schema_>,
      slotContent,
    };
  }

  /** The `ref` a wrapper exposes: the instance, or whatever refValue maps it to. */
  function useInstanceRef(
    ref: RefProp<Ref> | undefined,
    instance: ComponentInstance<Schema_, Api> | undefined,
  ): void {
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
  }

  /**
   * The default render: the instance's element inside React's container.
   *
   * This is the path every wrapper has always taken, unchanged. It is a separate
   * component from the dispatcher below only because the render path needs an
   * extra subscription hook, and a hook cannot be conditional.
   */
  function DefaultComponent(props: PublicProps) {
    // Read first, so the hook order never depends on the props. The seed is what
    // makes this instance's generated ids unique in the document and identical in
    // the server render and the hydration pass.
    const idSeed = useIdSeed();
    const { ref, content, descriptionChannel, instanceProps, slotContent } = translate(props);
    const seeded = factoryWithIdSeed(factory as SeededFactory<Schema_, Api>, idSeed);
    const instance = useComponent(seeded, instanceProps);
    // False during a server render and during hydration's first pass. Nothing of
    // the host's content is built there: the server has no component to put it in,
    // and React's server renderer cannot render a portal at all.
    const isClient = useIsClient();
    const host = useRef<HTMLDivElement | null>(null);

    // The host's own channels (a wrapper opts in) are written onto the
    // component's element after every commit: a class, a data attribute or a
    // style property reaches the same element the stylesheet and the host see,
    // and one the host stopped passing is removed rather than left behind.
    useIsomorphicLayoutEffect(() => {
      if (options.channels === true && instance !== undefined) {
        applyChannels(instance.element, props as unknown as Record<string, unknown>);
      }
    });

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
    // Two slot kinds, one portal target: a component that offers a content slot
    // fills it, and one that only offers a panel body - an overlay whose panel is
    // the composition seam - fills that instead, so parts written inside a panel
    // land in the panel rather than nowhere. A component with both (a dialog, a
    // popover) keeps the content slot: the panel slot sits inside it, and moving
    // the host's nodes past it would take them out of the content region.
    const slot = instance?.slots?.content ?? instance?.slots?.panel;
    const portalled =
      isClient && convertsChildren && !descriptionChannel && content !== undefined && slot !== undefined
        ? createPortal(content as ReactNode, slot, "content")
        : undefined;

    // A named slot is the element the component rendered for one of its own list
    // props (propSlot in @ui-kit/core); the host's React nodes are portalled into
    // it, so a slot holds a mounted component rather than a hole. The nodes are
    // owned by React exactly as the content slot's are, and the portal goes when
    // the prop stops carrying React content, which is what keeps no orphan behind.
    const slotPortals = useSlotPortals(instance, slotContent, isClient);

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

    useInstanceRef(ref, instance);

    // The described pass is synchronous and throwaway: `describe` runs setup and
    // `view` once, the description is plain data after that, and the scope is
    // released immediately so nothing it created outlives this render.
    let described: ReactNode | undefined;
    if (!isClient) {
      const pass = seeded.describe(instanceProps);
      try {
        described = descriptionNode(pass.description);
      } finally {
        pass.dispose();
      }
    }

    return reactCreateElement(
      container,
      { ref: host, "data-ui-kit-container": "" },
      isClient ? [portalled, ...slotPortals] : described,
    );
  }

  /**
   * The render escape hatch: the host's element carries the component's root.
   *
   * The instance is still created - it owns the machine, the api and the
   * listeners - but its element is never inserted. The host's render function
   * receives the primitive layer's part props (translated attributes, wrapped
   * listeners, a ref) and the component's state, and decides the tag. The kit's
   * accessibility behaviour travels with the props, so an <a> pressed by a
   * keyboard still reports a press.
   *
   * React content the host passed as children is handed to the render function
   * as part of those props: there is no slot to portal it into, because the
   * component's DOM is not in the document. Description-shaped children reach
   * the instance as they always did.
   */
  function RenderComponent(props: PublicProps) {
    // Same seed, same reason: this path produces the component's root attributes
    // from the described pass on a server and from the live instance afterwards,
    // and both have to name the same ids.
    const idSeed = useIdSeed();
    const { ref, content, descriptionChannel, instanceProps, slotContent } = translate(props);
    // There is no slot node on this path: the component's own element is never
    // inserted, so a React element in a named slot would have nowhere to go.
    // Refusing it here names the prop; converting instead would drop it silently.
    if (slotContent.length > 0) {
      const names = slotContent.map((entry) => '"' + entry.name + '"').join(", ");
      throw new Error(
        `${factory.name}: the render escape hatch owns the element, so the ` +
          names +
          " slot has no node to fill. Pass that slot its description children (toChildren), or render the component without its render prop.",
      );
    }
    const seeded = factoryWithIdSeed(factory as SeededFactory<Schema_, Api>, idSeed);
    const instance = useComponent(seeded, instanceProps);
    const hostChildren =
      content !== undefined && !(convertsChildren && descriptionChannel)
        ? (content as ReactNode)
        : undefined;
    // The part props are read from the instance's DOM, which lags the props by
    // one commit on a prop change: this render reads the previous description,
    // useComponent applies the new props in a layout effect, and the store's
    // MutationObserver re-renders before paint. That is the same "instance owns
    // its DOM" contract the default path has; it is just visible here because the
    // host's element is built from that DOM.
    const part = usePrimitivePart(seeded, instance, instanceProps, hostChildren);
    useInstanceRef(ref, instance);
    const render = props.render;
    if (render === undefined) {
      return null;
    }
    return render(part.props, part.state) as ReactElement | null;
  }



/**
 * Whether a description tree contains a content slot.
 *
 * `contentSlot` emits a description whose only attribute is `data-slot`, with a
 * ref attached. A component's own part may emit `data-slot` too (the compatibility
 * alias for the reference stylesheets' slot names), so the ref is the second half
 * of the test — and a slot is exactly the node the direct path cannot serve.
 */
function hasContentSlot(description: Description | undefined): boolean {
  if (description === undefined) {
    return false;
  }
  const attrs = description.attrs ?? {};
  const names = Object.keys(attrs);
  if (names.length === 1 && names[0] === "data-slot" && description.ref !== undefined) {
    return true;
  }
  for (const child of description.children ?? []) {
    if (child !== null && typeof child === "object" && "tag" in child && hasContentSlot(child)) {
      return true;
    }
  }
  return false;
}

  /**
   * The direct render: React renders one node, the component's own root element.
   *
   * The instance is created and driven exactly as the default path does — same
   * machine, same api, same listeners — but React renders the component's root
   * tag with the props `usePrimitivePart` read off it, instead of rendering a
   * container and letting a layout effect move the element inside. One node
   * instead of two, which is what makes a component usable inline (a `div` inside
   * a `<p>` is invalid HTML) and addressable by a stylesheet without passing
   * through a wrapper.
   *
   * What it cannot do, and why the option is not the default. The element React
   * commits is not `instance.element`: React cannot render a node that already
   * exists. The instance keeps its own element — that is where its machine, its
   * slot refs and `mount()` live — and React renders a second one with the same
   * tag and the same attributes. The two stay in step because every render reads
   * the description the previous patch produced, and `usePrimitivePart`'s store
   * subscription re-renders when a patch changes it. Two things do not survive
   * that arrangement, and both are refused rather than approximated:
   *
   * - **A content slot.** The slot is an element inside the instance's tree, and
   *   the host's React children are portalled into it. With two elements there
   *   would be two slot nodes and a portal into the wrong one, so a component
   *   that offers a slot keeps the container.
   * - **A portalled root.** The renderer moves such a node under the platform's
   *   layer root, which React does not own.
   *
   * A ref on the direct path receives the instance, like every other wrapper. Its
   * `element` is the instance's own node rather than the committed one; a host
   * that needs the node in the document queries it from the DOM.
   */
  function DirectComponent(props: PublicProps) {
    const idSeed = useIdSeed();
    const { ref, content, descriptionChannel, instanceProps } = translate(props);
    const seeded = factoryWithIdSeed(factory as SeededFactory<Schema_, Api>, idSeed);
    const instance = useComponent(seeded, instanceProps);

    // Children become descriptions: a direct wrapper has no slot element to
    // portal React's nodes into, so the description channel is the only one it
    // can honour. A component that offers a slot is refused below, so this only
    // runs for one that takes `children` as a description list.
    const converted =
      convertsChildren && !descriptionChannel && content !== undefined
        ? toChildren(content as ReactNode)
        : undefined;
    useIsomorphicLayoutEffect(() => {
      if (converted === undefined || instance === undefined) {
        return;
      }
      instance.update({ ...instanceProps, children: converted } as PropsOf<Schema_>);
      flush();
    });

    useInstanceRef(ref, instance);

    // The part props come from the instance's element once it exists, and from a
    // throwaway described pass during a server render (and hydration's first
    // pass), where there is no element at all. Both produce the same tag,
    // attributes and ids, so the server markup and the first client render agree.
    const part = usePrimitivePart(seeded, instance, instanceProps, undefined);

    if (part.description?.portal === true) {
      throw new Error(
        `${factory.name}: element: "direct" cannot be used on a component whose root is ` +
          "portalled (the renderer moves it under the layer root, which React does not own). " +
          "Render the component without the option, or without a portal-rooted definition.",
      );
    }
    // The second refusal, and the one this contract turns on: a slot means React
    // children have to reach an element the instance created, and this path
    // renders a different element with the same tag. Refusing it here names the
    // component instead of producing a silently empty or duplicated slot.
    if (part.slots !== undefined && Object.keys(part.slots).length > 0 || hasContentSlot(part.description)) {
      throw new Error(
        `${factory.name}: element: "direct" cannot serve a content slot. React cannot render the ` +
          "instance's own element, so the slot would have two nodes and the host's children would " +
          'land in the wrong one. Render the component without the option, or pass `render`.',
      );
    }

    // The host's channels reach the committed element through props, not through
    // the post-commit attribute writes the container path uses: React is the only
    // writer on this path.
    const hostChannels =
      options.channels === true ? hostChannelProps(props as unknown as Record<string, unknown>) : undefined;
    const merged: Record<string, unknown> = {
      ...(part.props as unknown as Record<string, unknown>),
      ...hostChannels,
    };
    // The root's own content when the host supplied none, with the precedence
    // `usePart` applies: host children win, then what the component rendered.
    if (merged.children === undefined && part.content !== undefined) {
      merged.children = part.content;
    }

    return renderElement(part.tag, merged as PartElementProps, undefined, part.state) as ReactNode;
  }

  /**
   * The dispatcher: one component value, two implementations.
   *
   * A component without `render` is the generated component it has always been
   * (DefaultComponent: the same hooks, the same output). A component with
   * `render` takes the primitive path. The choice cannot be a conditional hook,
   * so it is a choice of component: switching the prop on a mounted wrapper
   * remounts it, which is the honest cost of changing who owns the DOM.
   */
  function Component(props: PublicProps): ReactElement {
    const render = props.render;
    if (typeof render === "function") {
      return reactCreateElement(RenderComponent, props);
    }
    return reactCreateElement(direct === true ? DirectComponent : DefaultComponent, props);
  }

  DefaultComponent.displayName = factory.name + ".Default";
  DirectComponent.displayName = factory.name + ".Direct";
  RenderComponent.displayName = factory.name + ".Render";
  Component.displayName = factory.name;
  return Component;
}
