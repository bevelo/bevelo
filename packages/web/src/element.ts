// A custom-element adapter: attributes in, an element out.
//
// A component instance already knows how to build and patch its own DOM
// (`{ element, api, update, dispose }`), so this adapter's whole job is to
//
//   1. create one instance when the element connects,
//   2. hand its element a place in the host (the element itself, or its shadow
//      root when `shadow: true`),
//   3. map attributes and properties onto props with `update`,
//   4. dispose the instance when the element disconnects.
//
// It is the second host for the same contract the React adapter uses, and it
// holds no component policy of its own: any behaviour visible here came from the
// component definition.
//
// The generated distribution (`src/elements`, written by
// `scripts/generate-elements.mjs`) passes three extra tables, and they are the
// whole difference between a hand-written definition and a generated one:
//
// - `bindings` says which props an attribute can carry and how its string is
//   read (./runtime/coercion). Without it each prop's schema kind decides, which
//   is right for the primitives and wrong for a `prop.data<number>()`: the kind
//   says "data", and only the generated table knows the number is a number.
// - `events` says which callback props are reported as DOM events, and under
//   which name (./runtime/events).
// - `hydrate` adopts server-rendered markup on connect instead of ignoring it
//   (./runtime/hydration).
//
// Attribute and property are two views of one value, and the attribute is the
// stored one: a property setter reflects onto the attribute, and the attribute
// callback re-reads it, so CSS, markup and script cannot disagree. A value with
// no faithful string form — a callback, an object, an array handed to a text
// prop — is kept as a property-only override instead; stringifying it would hand
// the component "[object Object]" and lose the value for good. The earlier
// version of this file kept a property map that outranked the attribute forever,
// which made an attribute written *after* a property invisible; reflection is
// what fixes that, and it costs one case: an override stays an override until
// `undefined` clears it, because there is only one storage location per value.
//
// Every generated element is light-DOM. Shadow DOM would encapsulate exactly the
// two things this kit relies on being page-global: the stylesheet (tokens live on
// `:root`, and a component's rules are written against the page) and the markup
// page code queries (a host styling or measuring an inner part). The `shadow`
// option stays for a host that genuinely wants encapsulation and accepts both
// costs; no generated element sets it.
//
// Light-DOM children follow the same contract React uses: a component that
// renders a content slot (`instance.slots.content`) gets the host's light-DOM
// nodes adopted into that slot on connect and moved back to the host on
// disconnect, so a moved element keeps its markup. A definition with no
// `children` prop moves them into its own element, as before. Only a component
// that declares a children prop but renders no slot is still a gap: the adapter
// cannot turn DOM into the description children that prop expects, so it leaves
// the host's markup alone and warns once in development.
//
// Deliberately absent: an `upgradeAll(tag)` helper. Custom elements upgrade
// themselves once defined; a manual sweep would only race the registry.
//
// Registration is guarded (./runtime/element-registry), so importing a generated
// element module — which calls this at module top level — does nothing on a host
// with no custom-element registry. That guard is what makes the package
// SSR-safe; without it, importing `@ui-kit/web` on a server throws before a
// component is ever rendered.
//
// @stable — follows semver.

import type { ComponentInstance, Description, PropSpec, PropsOf } from "@ui-kit/core";
import { createChangeQueue } from "./runtime/change-queue";
import type { ChangeQueue } from "./runtime/change-queue";
import { attributeNameFor, codecFor, coercionForKind } from "./runtime/coercion";
import type { Coercion } from "./runtime/coercion";
import { customisedBase, elementBase, hasElementRegistry, registerElement } from "./runtime/element-registry";
import { createReporter } from "./runtime/events";
import { adoptServerMarkup, renderElementMarkup } from "./runtime/hydration";
import { adoptParts, restoreParts } from "./parts";
import type { AdoptedPart } from "./parts";
import type { RenderElementOptions } from "./runtime/hydration";

type Schema = Record<string, PropSpec<unknown, readonly string[]>>;

/** What `defineComponent` returns, as far as an adapter needs to know. */
export interface ComponentFactory<Schema_ extends Schema, Api> {
  (props?: PropsOf<Schema_>): ComponentInstance<Schema_, Api>;
  readonly name: string;
  readonly props: Schema_;
  /**
   * One description, without a DOM: the server render and the hydration pass.
   *
   * Optional because a hand-written definition may not offer it, and a host that
   * only needs the browser never asks.
   */
  readonly describe?: (props?: PropsOf<Schema_>) => {
    readonly description: Description;
    dispose(): void;
  };
}

export interface DefineElementOptions {
  /** The custom element name; it must contain a hyphen. */
  tag: string;
  /**
   * Props whose value is a host callback returning content, converted before the
   * component sees them. A callback prop's schema says `fn`, so the adapter
   * cannot infer that its result is content; the component that offers one
   * declares the conversion here (the React adapter has the same option).
   */
  renderProps?: Record<string, (value: unknown) => unknown>;
  /** Place the component's element in a shadow root instead of the host. */
  shadow?: boolean;
  /** The built-in tag this definition customises (customised built-in). */
  extends?: string;
  /**
   * Which props an attribute can carry, and how its string is read.
   *
   * Generated from the component's schema (see scripts/generate-elements.mjs):
   * a prop absent here is property-only, which is how a callback or an object
   * value is kept off the attribute channel. Omitted entirely, every kind that
   * has a string form is an attribute, which is the right default for a
   * definition written by hand against the primitives.
   */
  bindings?: Record<string, Coercion>;
  /**
   * Which callback props are reported as DOM events, and the event name each
   * one becomes. Generated, because only the generator reads a prop's type.
   */
  events?: Record<string, string>;
  /**
   * Adopt server-rendered markup instead of ignoring it: on connect, the
   * component's live element replaces the markup in place and focus inside it
   * follows (./runtime/hydration).
   *
   * Inert with `shadow: true`: a server cannot render into a shadow root, so
   * there is nothing under the host to adopt.
   */
  hydrate?: boolean;
}

/** The props a host may set as properties on the element, by prop name.
 *
 * Derived from `PropsOf` rather than from `keyof Schema_` so the alias props a
 * definition declares (`onPress` next to `onClick`) are settable too: the
 * factory's type parameter is the declared schema, and the aliases live in the
 * props type it produces. */
export type ElementProps<Schema_ extends Schema> = {
  [K in keyof PropsOf<Schema_>]?: PropsOf<Schema_>[K];
};

/** A connected custom element whose instance and api the host can reach. */
export type UIElement<Schema_ extends Schema, Api> = HTMLElement &
  ElementProps<Schema_> & {
    /** The live component instance; available after connection. */
    readonly instance: ComponentInstance<Schema_, Api>;
    /** The instance's imperative api; available after connection. */
    readonly api: Api;
    /**
     * Whether this element adopted server markup when it connected.
     *
     * The only public trace of a decision that is otherwise invisible in the
     * DOM: a host debugging a double render (or a client mount that replaced a
     * server render it meant to hydrate) reads this instead of guessing from
     * timing.
     */
    readonly hydrated: boolean;
  };

export interface UIElementConstructor<Schema_ extends Schema, Api> {
  new (): UIElement<Schema_, Api>;
  readonly prototype: UIElement<Schema_, Api>;
  /** The attributes the registry watches, derived from the schema. */
  readonly observedAttributes: readonly string[];
  /** The tag this class was defined for. */
  readonly tag: string;
  /** The DOM events this element reports, by the prop that reports them. */
  readonly events: Readonly<Record<string, string>>;
  /**
   * The host element with the component's markup inside it, as a string: the
   * server half of the distribution, and the markup `hydrate` on the client
   * adopts. No DOM is touched, so it is callable from a server render.
   */
  render(props?: PropsOf<Schema_>, options?: { hydrate?: boolean }): string;
}

/** Production builds stay quiet about the light-DOM limitation; everything
 * else (dev server, tests, unbundled browser use) warns once. */
function isDevelopment(): boolean {
  // The property is read in place, not through an alias: a bundler rewrites `import.meta.env`
  // statically, and an alias makes it a dynamic access that the dev runner rejects outright.
  return (import.meta as unknown as { env?: { PROD?: boolean } }).env?.PROD !== true;
}

/** One prop's attribute story: the name it is written under, and how it is read. */
interface Binding {
  readonly attribute: string;
  readonly coercion: Coercion;
}

/**
 * Registers a component definition as a custom element and returns its class.
 *
 * Attribute mapping follows the factory's prop schema, so the schema stays the
 * single declaration of a prop: `boolean` is presence, `number` is a parsed
 * float (an unparseable value means "not given", so the default applies), and
 * `text`/`choice`/`data` are the string itself unless `bindings` says
 * otherwise. `list` and `fn` props are not observed attributes; set them as
 * properties. Attribute names are the kebab-case form of the prop name.
 *
 * A property set on the element is written through to the attribute, so reading
 * the attribute afterwards answers the same value; setting it to `undefined`
 * removes the attribute and the schema default applies again.
 */
export function defineElement<Schema_ extends Schema, Api>(
  factory: ComponentFactory<Schema_, Api>,
  options: DefineElementOptions,
): UIElementConstructor<Schema_, Api> {
  const tag = options.tag;
  if (!tag.includes("-")) {
    // The registry would refuse this too, with a message about a name it does not
    // accept; failing here names the definition instead.
    throw new Error(`[ui-kit] "${tag}" is not a custom element name: it needs a hyphen.`);
  }
  const useShadow = options.shadow ?? false;
  const hydrate = options.hydrate === true && !useShadow;
  const declaresChildren = "children" in factory.props;

  // The schema is the one declaration: attribute names and property names are
  // both derived here, so neither can drift from the props a component declares.
  const bindings = new Map<string, Binding>();
  const provided = options.bindings;
  if (provided === undefined) {
    for (const [propName, spec] of Object.entries(factory.props)) {
      if (spec.aliasOf !== undefined) {
        continue;
      }
      const coercion = coercionForKind(spec.kind);
      if (coercion !== undefined) {
        bindings.set(propName, { attribute: attributeNameFor(propName), coercion });
      }
    }
  } else {
    for (const [propName, coercion] of Object.entries(provided)) {
      const spec = factory.props[propName];
      if (spec === undefined) {
        throw new Error(
          `<${tag}>: bindings names "${propName}", which the ${factory.name} schema does not declare.`,
        );
      }
      // Resolved once here so a generated table with a coercions typo fails at
      // import, where the stack names the element, rather than at the first
      // attribute read.
      codecFor(coercion);
      bindings.set(propName, { attribute: attributeNameFor(propName), coercion });
    }
  }

  const attributeToProp = new Map<string, string>();
  const observedAttributes: string[] = [];
  for (const propName of Object.keys(factory.props)) {
    const binding = bindings.get(propName);
    if (binding === undefined) {
      continue;
    }
    attributeToProp.set(binding.attribute, propName);
    observedAttributes.push(binding.attribute);
  }

  const events: Record<string, string> = options.events ?? {};
  for (const propName of Object.keys(events)) {
    const spec = factory.props[propName];
    if (spec === undefined) {
      throw new Error(
        `<${tag}>: events names "${propName}", which the ${factory.name} schema does not declare.`,
      );
    }
    if (spec.kind !== "fn") {
      throw new Error(
        `<${tag}>: events names "${propName}", which the ${factory.name} schema declares as ${spec.kind} rather than a callback.`,
      );
    }
  }

  // A customised built-in definition has to extend that built-in's interface,
  // not plain HTMLElement: the registry constructs it through the built-in's
  // constructor. The constructor is read from a created element rather than a
  // hardcoded tag-to-constructor table, so every built-in works without this
  // module maintaining a list that can go stale. Without a registry there is no
  // built-in class to read and nothing to register, so the plain base stands in.
  const Base =
    options.extends === undefined || !hasElementRegistry()
      ? elementBase()
      : customisedBase(options.extends);

  interface ElementState {
    /** Property-only values and host callbacks, by canonical prop name. */
    props: Map<string, unknown>;
    instance: ComponentInstance<Schema_, Api> | null;
    /** The host's own nodes, moved into the instance's element on connect. */
    adopted: ChildNode[];
    /** `data-part` children adopted into the instance's part tree. */
    parts: AdoptedPart[];
    /** The node this adapter placed, or null when the renderer placed a portal. */
    placed: HTMLElement | null;
    /** One stable reporter per event prop, so an update is not a new callback. */
    reporters: Map<string, (...args: unknown[]) => void>;
    /** Writes ask the queue for a delivery instead of delivering one. */
    queue: ChangeQueue;
    /** True while a setter is writing its own attribute, so the callback the
     * write fires is not mistaken for a host edit. */
    reflecting: boolean;
    /** Set when server markup was adopted, so the host can tell the two paths
     * apart after the fact. */
    hydrated: boolean;
  }

  const states = new WeakMap<HTMLElement, ElementState>();

  function deliver(element: HTMLElement): void {
    const state = stateFor(element);
    state.instance?.update(collect(element));
  }

  function stateFor(element: HTMLElement): ElementState {
    let state = states.get(element);
    if (state === undefined) {
      state = {
        props: new Map(),
        instance: null,
        adopted: [],
        parts: [],
        placed: null,
        reporters: new Map(),
        queue: createChangeQueue(() => deliver(element)),
        reflecting: false,
        hydrated: false,
      };
      states.set(element, state);
    }
    return state;
  }

  function effective(
    element: HTMLElement,
    state: ElementState,
    propName: string,
    spec: PropSpec<unknown>,
  ): unknown {
    if (state.props.has(propName)) {
      return state.props.get(propName);
    }
    const binding = bindings.get(propName);
    if (binding !== undefined) {
      const raw = element.getAttribute(binding.attribute);
      if (raw !== null) {
        const value = codecFor(binding.coercion).read(raw);
        if (value !== undefined) {
          return value;
        }
      }
    }
    return spec.default;
  }

  function reporterFor(
    element: HTMLElement,
    state: ElementState,
    propName: string,
    eventName: string,
  ): (...args: unknown[]) => void {
    let reporter = state.reporters.get(propName);
    if (reporter === undefined) {
      reporter = createReporter(element, eventName, () => state.props.get(propName));
      state.reporters.set(propName, reporter);
    }
    return reporter;
  }

  function collect(element: HTMLElement): PropsOf<Schema_> {
    const state = stateFor(element);
    const props: Record<string, unknown> = {};
    const renderProps = options.renderProps ?? {};
    for (const [propName, spec] of Object.entries(factory.props)) {
      // An alias carries whatever the host set on its canonical prop: the pair is
      // one callback under two names, and the component may read either.
      const canonical = spec.aliasOf;
      if (canonical !== undefined) {
        props[propName] = state.props.get(canonical);
        continue;
      }
      const eventName = events[propName];
      if (eventName !== undefined) {
        props[propName] = reporterFor(element, state, propName, eventName);
        continue;
      }
      const value = effective(element, state, propName, spec);
      const convert = renderProps[propName];
      props[propName] = convert !== undefined && value !== undefined ? convert(value) : value;
    }
    return props as PropsOf<Schema_>;
  }

  /** Writes the attribute a value reflects to, without treating the callback it
   * fires as a host edit. */
  function reflect(element: HTMLElement, state: ElementState, binding: Binding, text: string | null): void {
    const before = state.reflecting;
    state.reflecting = true;
    try {
      if (text === null) {
        if (element.hasAttribute(binding.attribute)) {
          element.removeAttribute(binding.attribute);
        }
      } else if (element.getAttribute(binding.attribute) !== text) {
        element.setAttribute(binding.attribute, text);
      }
    } finally {
      state.reflecting = before;
    }
  }

  function writeProperty(
    element: HTMLElement,
    propName: string,
    spec: PropSpec<unknown>,
    value: unknown,
  ): void {
    const canonical = spec.aliasOf ?? propName;
    const state = stateFor(element);
    const binding = bindings.get(canonical);
    if (value === undefined) {
      state.props.delete(canonical);
      if (binding !== undefined) {
        reflect(element, state, binding, null);
      }
      state.queue.request();
      return;
    }
    if (binding !== undefined) {
      const codec = codecFor(binding.coercion);
      if (codec.accepts(value)) {
        state.props.delete(canonical);
        reflect(element, state, binding, codec.write(value));
        state.queue.request();
        return;
      }
    }
    // No faithful string form: a callback, an object, an array for a text prop.
    // The property channel carries it, and the attribute (if one was there) stays
    // as the value to fall back to once the override is cleared.
    state.props.set(canonical, value);
    state.queue.request();
  }

  let warnedAboutChildren = false;
  function warnAboutChildren(): void {
    if (warnedAboutChildren || !isDevelopment()) {
      return;
    }
    warnedAboutChildren = true;
    console.warn(
      `[ui-kit] <${tag}>: light-DOM children are not adopted because the component declares a children prop but renders no content slot. Set the children property instead.`,
    );
  }

  class CustomElement extends Base {
    constructor() {
      super();
      stateFor(this);
    }

    static get observedAttributes(): readonly string[] {
      return observedAttributes;
    }

    static get tag(): string {
      return tag;
    }

    static get events(): Readonly<Record<string, string>> {
      return events;
    }

    static render(props: PropsOf<Schema_> = {}, renderOptions: { hydrate?: boolean } = {}): string {
      const options_: RenderElementOptions = { tag };
      if (options.bindings !== undefined) {
        options_.bindings = options.bindings;
      }
      if (renderOptions.hydrate === true) {
        options_.hydrate = true;
      }
      return renderElementMarkup(factory, options_, props);
    }

    connectedCallback(): void {
      const state = stateFor(this);
      if (state.instance !== null) {
        return;
      }

      const instance = factory(collect(this));
      state.instance = instance;

      // Hydration owns the whole connect path when it finds server markup: the
      // live tree replaces it in place, so there is no light DOM left to adopt
      // and no element of ours to append. The opt-in is the definition's flag or
      // the host's own `hydrate` attribute — markup a server wrote says so, and
      // an element a page wrote by hand does not, which is what keeps authored
      // light-DOM children from being read as stale server output.
      const wantsHydration = !useShadow && (hydrate || this.hasAttribute("hydrate"));
      if (wantsHydration && adoptServerMarkup(this, instance.element) === "adopted") {
        state.placed = instance.element;
        state.hydrated = true;
        return;
      }

      const host: HTMLElement | ShadowRoot = useShadow
        ? (this.shadowRoot ?? this.attachShadow({ mode: "open" }))
        : this;

      // The slot the component rendered for host content, if it offers one: that
      // is where the host's light-DOM children go. Capture before placing the
      // instance element, so neither the capture nor the child count can include
      // the node this adapter is about to add. A component with a children prop
      // and no slot has nowhere to put DOM, so its markup is left alone (the
      // warning below explains why).
      const slot = instance.slots?.content;
      // `data-part` children are claimed before content adoption: they move
      // into the instance's part tree, so they must leave `childNodes` first
      // or the slot would swallow them as ordinary content. Light DOM only —
      // in a shadow root the host's children are not rendered anyway.
      if (!useShadow) {
        state.parts = adoptParts(instance.element, this);
      }
      const lightChildCount = this.childNodes.length;
      const hostChildren = slot !== undefined || !declaresChildren ? [...this.childNodes] : [];

      // A parented root was placed by the renderer (a portal owns its own home
      // in the layer root). Moving it here would defeat that, so only an
      // unparented root is ours to place.
      if (instance.element.parentElement === null) {
        host.append(instance.element);
        state.placed = instance.element;
      }

      // A slot is inside the instance's element wherever that element lives, so
      // adoption works for a portalled panel too.
      const target = slot ?? state.placed ?? undefined;
      if (target !== undefined && hostChildren.length > 0) {
        for (const node of hostChildren) {
          target.append(node);
        }
        state.adopted = hostChildren;
      }

      if (declaresChildren && slot === undefined && lightChildCount > 0) {
        warnAboutChildren();
      }
    }

    disconnectedCallback(): void {
      const state = stateFor(this);
      const instance = state.instance;
      if (instance === null) {
        return;
      }
      state.instance = null;

      // The host's own nodes were only borrowed; put them back before removing
      // the instance element that currently contains them, so a moved element
      // does not lose its markup.
      if (state.adopted.length > 0) {
        for (const node of state.adopted) {
          this.append(node);
        }
        state.adopted = [];
      }

      // Parts go home before the instance element leaves: their host nodes
      // live inside it, and the projection's dispose restores their own
      // attributes and listeners on the way out.
      if (state.parts.length > 0) {
        restoreParts(state.parts, this);
        state.parts = [];
      }

      const placed = state.placed;
      state.placed = null;
      placed?.remove();
      instance.dispose();
    }

    attributeChangedCallback(name: string): void {
      const propName = attributeToProp.get(name);
      if (propName === undefined) {
        return;
      }
      const state = stateFor(this);
      // A property setter wrote this attribute on its way out; it has asked for
      // the delivery itself, and asking twice would deliver twice.
      if (state.reflecting) {
        return;
      }
      state.queue.request();
    }

    get instance(): ComponentInstance<Schema_, Api> {
      const state = stateFor(this);
      if (state.instance === null) {
        throw new Error(
          `<${tag}> has no instance: connect it before reading .instance or .api.`,
        );
      }
      return state.instance;
    }

    get api(): Api {
      return this.instance.api;
    }

    get hydrated(): boolean {
      return stateFor(this).hydrated;
    }
  }

  // One accessor pair per prop, defined from the schema rather than declared by
  // hand: a prop added to the definition is a property on the element with no
  // second edit here.
  for (const [propName, spec] of Object.entries(factory.props)) {
    Object.defineProperty(CustomElement.prototype, propName, {
      configurable: true,
      enumerable: true,
      get(this: HTMLElement) {
        const state = stateFor(this);
        return effective(this, state, spec.aliasOf ?? propName, spec);
      },
      set(this: HTMLElement, value: unknown) {
        writeProperty(this, propName, spec, value);
      },
    });
  }

  registerElement(tag, CustomElement, options.extends);

  return CustomElement as unknown as UIElementConstructor<Schema_, Api>;
}
