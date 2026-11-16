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
// @stable — follows semver.

import type { ComponentInstance, PropSpec, PropsOf } from "@ui-kit/core";

type Schema = Record<string, PropSpec<unknown, readonly string[]>>;

/** What `defineComponent` returns, as far as an adapter needs to know. */
export interface ComponentFactory<Schema_ extends Schema, Api> {
  (props?: PropsOf<Schema_>): ComponentInstance<Schema_, Api>;
  readonly name: string;
  readonly props: Schema_;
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
  };

export interface UIElementConstructor<Schema_ extends Schema, Api> {
  new (): UIElement<Schema_, Api>;
  readonly prototype: UIElement<Schema_, Api>;
  /** The attributes the registry watches, derived from the prop schema. */
  readonly observedAttributes: readonly string[];
  /** The tag this class was defined for. */
  readonly tag: string;
}

/** `focusableWhenDisabled` -> `focusable-when-disabled`. */
function toAttributeName(propName: string): string {
  return propName.replace(/([a-z0-9])([A-Z])/gu, "$1-$2").toLowerCase();
}

/** Kinds a HTML attribute can express. `list` and `fn` are property-only:
 * an attribute is a string, and neither a collection nor a function has a
 * faithful string form. */
function isAttributeKind(kind: PropSpec<unknown>["kind"]): boolean {
  return kind !== "list" && kind !== "fn";
}

/**
 * Reads one attribute into the prop value it stands for.
 *
 * A missing attribute is not "false" or an empty string: it is "the prop was not
 * given", so it answers `undefined` and the schema default applies. That is the
 * only mapping under which a `prop.boolean(true)` default is still reachable
 * from markup.
 */
function fromAttribute(spec: PropSpec<unknown>, raw: string): unknown {
  switch (spec.kind) {
    case "boolean":
      return true;
    case "number": {
      const parsed = Number.parseFloat(raw);
      return Number.isFinite(parsed) ? parsed : undefined;
    }
    default:
      return raw;
  }
}

/** Production builds stay quiet about the light-DOM limitation; everything
 * else (dev server, tests, unbundled browser use) warns once. */
function isDevelopment(): boolean {
  // The property is read in place, not through an alias: a bundler rewrites `import.meta.env`
  // statically, and an alias makes it a dynamic access that the dev runner rejects outright.
  return (import.meta as unknown as { env?: { PROD?: boolean } }).env?.PROD !== true;
}

/**
 * Registers a component definition as a custom element and returns its class.
 *
 * Attribute mapping follows the factory's prop schema, so the schema stays the
 * single declaration of a prop: `boolean` is presence, `number` is a parsed
 * float (an unparseable value means "not given", so the default applies), and
 * `text`/`choice`/`data` are the string itself. `list` and `fn` props are not
 * observed attributes; set them as properties. Attribute names are the kebab-case
 * form of the prop name.
 *
 * A property set on the element always wins over the attribute of the same name,
 * including a property set before the element is connected: markup is the
 * declarative channel, a property is the imperative correction, and a correction
 * is not overwritten by the value it corrects. Setting the property to
 * `undefined` removes the correction and the attribute (or default) applies
 * again.
 */
export function defineElement<Schema_ extends Schema, Api>(
  factory: ComponentFactory<Schema_, Api>,
  options: DefineElementOptions,
): UIElementConstructor<Schema_, Api> {
  const tag = options.tag;
  const useShadow = options.shadow ?? false;
  const declaresChildren = "children" in factory.props;

  // The schema is the one declaration: attribute names and property names are
  // both derived here, so neither can drift from the props a component declares.
  const attributeToProp = new Map<string, string>();
  for (const [propName, spec] of Object.entries(factory.props)) {
    if (isAttributeKind(spec.kind)) {
      attributeToProp.set(toAttributeName(propName), propName);
    }
  }
  const observedAttributes = [...attributeToProp.keys()];

  interface ElementState {
    /** Properties the host set explicitly; they outrank attributes. */
    properties: Map<string, unknown>;
    instance: ComponentInstance<Schema_, Api> | null;
    /** The host's own nodes, moved into the instance's element on connect. */
    adopted: ChildNode[];
    /** The node this adapter placed, or null when the renderer placed a portal. */
    placed: HTMLElement | null;
  }

  const states = new WeakMap<HTMLElement, ElementState>();

  function stateFor(element: HTMLElement): ElementState {
    let state = states.get(element);
    if (state === undefined) {
      state = { properties: new Map(), instance: null, adopted: [], placed: null };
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
    if (state.properties.has(propName)) {
      return state.properties.get(propName);
    }
    if (isAttributeKind(spec.kind)) {
      const raw = element.getAttribute(toAttributeName(propName));
      if (raw !== null) {
        const value = fromAttribute(spec, raw);
        if (value !== undefined) {
          return value;
        }
      }
    }
    return spec.default;
  }

  function collect(element: HTMLElement): PropsOf<Schema_> {
    const state = stateFor(element);
    const props: Record<string, unknown> = {};
    const renderProps = options.renderProps ?? {};
    for (const [propName, spec] of Object.entries(factory.props)) {
      const value = effective(element, state, propName, spec);
      const convert = renderProps[propName];
      props[propName] = convert !== undefined && value !== undefined ? convert(value) : value;
    }
    return props as PropsOf<Schema_>;
  }

  function writeProperty(element: HTMLElement, propName: string, value: unknown): void {
    const state = stateFor(element);
    if (value === undefined) {
      state.properties.delete(propName);
    } else {
      state.properties.set(propName, value);
    }
    state.instance?.update(collect(element));
  }

  // A customised built-in definition has to extend that built-in's interface,
  // not plain HTMLElement: the registry constructs it through the built-in's
  // constructor. The constructor is read from a created element rather than a
  // hardcoded tag-to-constructor table, so every built-in works without this
  // module maintaining a list that can go stale.
  const Base =
    options.extends === undefined
      ? HTMLElement
      : (document.createElement(options.extends).constructor as unknown as typeof HTMLElement);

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

    connectedCallback(): void {
      const state = stateFor(this);
      if (state.instance !== null) {
        return;
      }

      const instance = factory(collect(this));
      state.instance = instance;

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

      const placed = state.placed;
      state.placed = null;
      placed?.remove();
      instance.dispose();
    }

    attributeChangedCallback(name: string): void {
      if (!attributeToProp.has(name)) {
        return;
      }
      const state = stateFor(this);
      state.instance?.update(collect(this));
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
  }

  // One accessor pair per prop, defined from the schema rather than declared by
  // hand: a prop added to the definition is a property on the element with no
  // second edit here.
  for (const [propName, spec] of Object.entries(factory.props)) {
    Object.defineProperty(CustomElement.prototype, propName, {
      configurable: true,
      enumerable: true,
      get(this: HTMLElement) {
        return effective(this, stateFor(this), propName, spec);
      },
      set(this: HTMLElement, value: unknown) {
        writeProperty(this, propName, value);
      },
    });
  }

  if (options.extends === undefined) {
    customElements.define(tag, CustomElement);
  } else {
    customElements.define(tag, CustomElement, { extends: options.extends });
  }

  return CustomElement as unknown as UIElementConstructor<Schema_, Api>;
}
