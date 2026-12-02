// The strict element runtime: one generic binder from a headless primitive to
// a custom element. Where the legacy path mounts a component instance and
// adopts its element, this path renders a composition — a function of the
// primitive's parts into the description channel — into the host's light DOM
// with the patching renderer. The same composition serializes for SSR, so the
// client and the server never disagree about structure.
//
// Host children present before connect are captured as the default slot: the
// composition receives them as live nodes and places them where the component
// documents its content. Node identity is stable across renders, so patching
// keeps their place and their focus.
//
// @experimental — the web distribution's shape may change in any minor release.

import { bindPart, propKindOf, unwatched } from "@bevelo/core";
import type {
  BoundPartHandle,
  Child,
  PartAddress,
  PrimitiveFactory,
  PrimitiveInput,
  PrimitiveInstance,
  PrimitiveOptions,
  PropSpec,
} from "@bevelo/core";
import { attributeNameFor, codecFor, createReporter, elementBase, hasElementRegistry, registerElement, reportEvent } from "../runtime/index";
import type { Coercion } from "../runtime/index";
import { layerRoot } from "@bevelo/dom";
import { detachAll, patch, serialize } from "./render";
import type { Rendered } from "./render";

const hostPortalContainers = new WeakMap<HTMLElement, HTMLElement>();
const portalContainerHosts = new WeakMap<HTMLElement, HTMLElement>();

/** Returns the per-instance portal container created for a strict custom element. */
export function portalContainerOf(host: HTMLElement): HTMLElement | undefined {
  return hostPortalContainers.get(host);
}

/** Returns the owning custom element host for a `[data-portal]` container. */
export function portalHostOf(container: HTMLElement): HTMLElement | undefined {
  return portalContainerHosts.get(container);
}

function coercionFromSpec(spec: PropSpec): Coercion | undefined {
  const kind = propKindOf(spec);
  if (kind === "boolean") return "boolean";
  if (kind === "number") return "number";
  if (kind === "string" || kind === "id" || kind === "key") return "text";
  if (kind === "list") return "list";
  return undefined;
}

function resolveBindings(
  primitive: { readonly schema?: Partial<Record<string, PropSpec>> },
  explicit?: Record<string, Coercion>,
): Record<string, Coercion> {
  if (explicit !== undefined) {
    return explicit;
  }
  const derived: Record<string, Coercion> = {};
  for (const [name, spec] of Object.entries(primitive.schema ?? {})) {
    if (spec === undefined) continue;
    const coercion = coercionFromSpec(spec);
    if (coercion !== undefined) {
      derived[name] = coercion;
    }
  }
  return derived;
}

export interface StrictElementContext {
  /** The live primitive instance. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly instance: PrimitiveInstance<any, any, any>;
  /** One part's description node, with children inside. */
  part(name: string, children?: readonly (Child | Node)[], extraAttrs?: Record<string, unknown>, address?: number | { index?: number; scope?: string }): Child;
  /** The captured default-slot nodes, in document order. */
  readonly slot: readonly Node[];
  /** Read of the current option values after attribute folding. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly options: any;
}

export interface DefineStrictElementOptions {
  readonly tag: string;
  /** Prop name -> attribute coercion; when omitted, derived from `primitive.schema`. */
  readonly bindings?: Record<string, Coercion>;
  /** Callback prop -> DOM event name. */
  readonly events: Record<string, string>;
  /** The composition: parts and state in, description tree out. */
  readonly compose: (context: StrictElementContext) => readonly Child[];
  /** Constant options folded into every read — platform functions and static
   * wiring the attribute channel cannot carry. Host attributes win on a clash. */
  readonly extraOptions?: Record<string, unknown>;
  /** Adjusts a report's arguments before the host's callback and the DOM event
   * see them — the primitive's details object becomes the reason string the
   * element contract carries, for one. */
  readonly mapReport?: (callback: string, args: readonly unknown[]) => readonly unknown[];
  /**
   * DOM effects that need the rendered tree, run once after the first render:
   * a measurement or gesture binding that patches cannot express. The return is
   * the cleanup, run on disconnect.
   */
  readonly bind?: (host: HTMLElement, instance: StrictElementContext["instance"]) => void | (() => void);
  /**
   * Runs after every render, portalled or not: the layer sync a modal panel
   * needs, driven with the panel's attributes already patched.
   */
  readonly afterRender?: (host: HTMLElement, instance: StrictElementContext["instance"]) => void;
}

interface RenderState {
  children: Rendered[];
}

function pathWithin(root: Element, node: Element): readonly number[] | undefined {
  const path: number[] = [];
  let current: Element | null = node;
  while (current !== null && current !== root) {
    const parent: Element | null = current.parentElement;
    if (parent === null) return undefined;
    path.unshift([...parent.children].indexOf(current));
    current = parent;
  }
  return current === root ? path : undefined;
}

function elementAt(root: Element, path: readonly number[]): HTMLElement | undefined {
  let current: Element = root;
  for (const index of path) {
    const next = current.children[index];
    if (next === undefined) return undefined;
    current = next;
  }
  return current instanceof HTMLElement ? current : undefined;
}

function isNode(value: unknown): value is Node {
  return typeof Node !== "undefined" && value instanceof Node;
}

/** Builds the description node for one part: tag, attrs and listeners the
 * primitive wrote, with the composition's children inside. */
export function partChild(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  instance: PrimitiveInstance<any, any, any>,
  name: string,
  children: readonly (Child | Node)[] = [],
  extraAttrs: Record<string, unknown> = {},
  address?: number | { index?: number; scope?: string },
): Child {
  const part = instance.part(name, address);
  if (part === undefined) return null as unknown as Child;
  const attrs: Record<string, unknown> = {};
  const chained: Record<string, (event: Event) => void> = {};
  for (const [key, value] of Object.entries(extraAttrs)) {
    if (/^on[A-Z]/.test(key) && typeof value === "function") {
      chained[key.slice(2).toLowerCase()] = value as (event: Event) => void;
    } else {
      attrs[key] = value;
    }
  }
  const on: Record<string, (event: Event) => void> = { ...(part.on as Record<string, (event: Event) => void>) };
  for (const [eventName, listener] of Object.entries(chained)) {
    const own = on[eventName];
    on[eventName] = own === undefined
      ? listener
      : (event: Event): void => {
          listener(event);
          if (!event.defaultPrevented) {
            own(event);
          }
        };
  }
  const addressObj = typeof address === "object" && address !== null ? address : undefined;
  const addressKey = typeof address === "number" ? address : addressObj?.index;
  return {
    tag: part.tag,
    ...(part.portal === true ? { portal: true } : {}),
    key: addressKey === undefined ? `${name}:${addressObj?.scope ?? ""}` : `${name}:${addressKey}`,
    attrs: { ...part.attrs, ...attrs },
    on: on as never,
    children: children as readonly Child[],
  } as Child;
}

/** Public instance shape for elements created by `defineStrictElement`. @experimental */
export interface StrictElementInstance extends HTMLElement {
  [key: string]: unknown;
  hydrated: boolean;
  readonly instance: Omit<PrimitiveInstance<PrimitiveOptions, unknown, unknown>, "api"> & {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    readonly api: any;
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly api: any;
}

/** Public constructor shape for elements created by `defineStrictElement`. @experimental */
export interface StrictElementConstructor {
  new (...args: unknown[]): StrictElementInstance;
  readonly tag: string;
  readonly observedAttributes: readonly string[];
  readonly events: Record<string, string>;
  render(props?: Record<string, unknown>, options?: { hydrate?: boolean }): string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function defineStrictElement<Factory extends PrimitiveFactory<any, any, any>>(
  primitive: Factory,
  definition: DefineStrictElementOptions,
): StrictElementConstructor {
  type Instance = PrimitiveInstance<PrimitiveOptions, unknown, unknown>;
  const resolvedBindings = resolveBindings(primitive, definition.bindings);
  const bindingEntries = Object.entries(resolvedBindings);
  const attributeToProp = new Map<string, string>();
  for (const [prop] of bindingEntries) {
    attributeToProp.set(attributeNameFor(prop), prop);
  }

  const boundProps2 = new Set(Object.keys(resolvedBindings));
  const defaults = (primitive as { defaults?: Record<string, unknown> }).defaults ?? {};

  class StrictElement extends elementBase() {
    // Attributes are the typed surface; the property channel is dynamic.
    [key: string]: unknown;
    static readonly tag = definition.tag;
    static get observedAttributes(): readonly string[] {
      return bindingEntries.map(([prop]) => attributeNameFor(prop));
    }
    static readonly events = definition.events;

    /** Whether the connected markup was a server render the element adopted. */
    hydrated = false;
    private inner: Instance | undefined;
    private bindingCleanup: (() => void) | undefined;
    get instance(): Omit<Instance, "api"> & {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      api: any;
    } {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return this.inner as any;
    }

    /** The primitive's api surface: the element's scripted control channel. */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    get api(): any {
      if (this.inner === undefined) throw new Error(`${definition.tag} is not connected`);
      return this.inner.api;
    }
    private unsubscribe: (() => void) | undefined;
    private readonly renderState: RenderState = { children: [] };
    private readonly portalState: RenderState = { children: [] };
    private portalContainer: HTMLElement | undefined;
    private slotNodes: Node[] = [];
    private slotCaptured = false;
    private readonly propertyOverrides = new Map<string, unknown>();
    private readonly partRefs = new Map<string, (el: HTMLElement | null) => void>();
    private readonly boundParts = new Map<
      string,
      { el: HTMLElement | null; handle: BoundPartHandle | null; address: PartAddress | undefined }
    >();

    connectedCallback(): void {
      if (this.inner !== undefined) return;
      const hydrating = this.hasAttribute("hydrate");
      this.hydrated = hydrating;
      let focusedPath: readonly number[] | undefined;
      if (hydrating) {
        const serverRoot = this.firstElementChild;
        const active = this.ownerDocument.activeElement;
        if (serverRoot !== null && active instanceof HTMLElement && serverRoot.contains(active) && active !== serverRoot) {
          focusedPath = pathWithin(serverRoot, active);
        }
        while (this.firstChild !== null) {
          this.removeChild(this.firstChild);
        }
        this.removeAttribute("hydrate");
      }
      if (!this.slotCaptured) {
        this.slotCaptured = true;
        this.slotNodes = hydrating
          ? []
          : [...this.childNodes].filter(
              (node) => node.nodeType !== 3 || (node.textContent ?? "").trim() !== "",
            );
      }
      this.inner = unwatched(() =>
        (primitive as (input?: PrimitiveInput<never>) => Instance)(this.readOptions() as never),
      );
      this.inner.keep();
      this.unsubscribe = (this.inner as Instance).subscribe(() => this.renderNow());
      this.renderNow();
      if (definition.bind !== undefined && this.bindingCleanup === undefined) {
        const cleanup = definition.bind(this, this.inner as Instance);
        if (typeof cleanup === "function") this.bindingCleanup = cleanup;
      }
      if (focusedPath !== undefined) {
        const root = this.firstElementChild;
        const target = root === null ? undefined : elementAt(root, focusedPath);
        target?.focus();
      }
    }

    disconnectedCallback(): void {
      this.bindingCleanup?.();
      this.bindingCleanup = undefined;
      this.unsubscribe?.();
      for (const entry of this.boundParts.values()) {
        entry.handle?.dispose();
        entry.handle = null;
        entry.el = null;
      }
      this.boundParts.clear();
      this.partRefs.clear();
      this.inner?.release();
      this.inner?.dispose();
      this.unsubscribe = undefined;
      this.inner = undefined;
      detachAll(this.renderState);
      detachAll(this.portalState);
      this.portalState.children = [];
      hostPortalContainers.delete(this);
      if (this.portalContainer !== undefined) portalContainerHosts.delete(this.portalContainer);
      this.portalContainer?.remove();
      this.portalContainer = undefined;
      this.renderState.children = [];
      while (this.firstChild !== null) {
        this.removeChild(this.firstChild);
      }
      for (const node of this.slotNodes) {
        this.append(node);
      }
      this.slotCaptured = false;
      this.slotNodes = [];
      this.hydrated = false;
    }

    attributeChangedCallback(): void {
      if (this.inner === undefined) return;
      this.instance.update(this.readOptions() as never);
    }

    private readOptions(): Record<string, unknown> {
      const out: Record<string, unknown> = {};
      for (const [prop, value] of this.propertyOverrides) {
        if (!boundProps2.has(prop)) out[prop] = value;
      }
      for (const [prop, coercion] of bindingEntries) {
        const override = this.propertyOverrides.get(prop);
        if (override !== undefined) {
          out[prop] = override;
          continue;
        }
        const attribute = attributeNameFor(prop);
        if (!this.hasAttribute(attribute)) {
          out[prop] = undefined;
          continue;
        }
        const codec = codecFor(coercion);
        out[prop] = codec.read(this.getAttribute(attribute) ?? "");
      }
      for (const [callback, eventName] of Object.entries(definition.events)) {
        if (definition.mapReport !== undefined) {
          const map = definition.mapReport;
          out[callback] = (...args: unknown[]) => {
            const mapped = map(callback, args);
            const host = (this as unknown as Record<string, unknown>)[callback];
            try {
              if (typeof host === "function") {
                (host as (...values: unknown[]) => unknown)(...mapped);
              }
            } finally {
              reportEvent(this, eventName, mapped);
            }
          };
        } else {
          out[callback] = createReporter(this, eventName, () => (this as unknown as Record<string, unknown>)[callback]);
        }
      }
      for (const [key, value] of Object.entries(definition.extraOptions ?? {})) {
        if (out[key] === undefined) out[key] = value;
      }
      return out;
    }

    private partRefFor(name: string, address?: number | PartAddress): (el: HTMLElement | null) => void {
      const addrObj: PartAddress | undefined =
        typeof address === "number" ? { index: address } : address;
      const key = `${name}:${addrObj?.index ?? ""}:${addrObj?.scope ?? ""}`;
      let ref = this.partRefs.get(key);
      if (ref === undefined) {
        ref = (el: HTMLElement | null) => {
          const instance = this.inner;
          let entry = this.boundParts.get(key);
          if (entry === undefined) {
            entry = { el: null, handle: null, address: addrObj };
            this.boundParts.set(key, entry);
          } else {
            entry.address = addrObj;
          }
          if (el !== entry.el) {
            entry.handle?.dispose();
            entry.handle = null;
            entry.el = el;
            if (el !== null && instance !== undefined) {
              entry.handle = bindPart(instance, name, el, addrObj, { attaches: "all" });
            }
          } else if (el !== null) {
            entry.handle?.sync(addrObj);
          }
        };
        this.partRefs.set(key, ref);
      }
      const existing = this.boundParts.get(key);
      if (existing !== undefined) {
        existing.address = addrObj;
      }
      return ref;
    }

    private context(): StrictElementContext {
      const instance = this.inner;
      if (instance === undefined) throw new Error(`${definition.tag} is not connected`);
      return {
        instance,
        part: (name, children, extraAttrs, address) => {
          const child = partChild(instance, name, children, extraAttrs, address) as {
            on?: Record<string, (event: Event) => void>;
            ref?: (el: HTMLElement | null) => void;
          } | null;
          if (child !== null) {
            if (child.on !== undefined) {
              for (const [key, listener] of Object.entries(child.on)) {
                child.on[key] = (event: Event): void => {
                  listener(event);
                  this.renderNow();
                };
              }
            }
            child.ref = this.partRefFor(name, address);
          }
          return child as never;
        },
        slot: this.slotNodes,
        options: instance.options(),
      };
    }

    renderNow(): void {
      if (this.inner === undefined) return;
      const tree = definition.compose(this.context());
      const hostChildren: unknown[] = [];
      const portalChildren: unknown[] = [];
      for (const child of tree) {
        if (
          child !== null && typeof child === "object" && !(child instanceof Node) &&
          (child as { portal?: boolean }).portal === true
        ) {
          portalChildren.push(child);
        } else {
          hostChildren.push(child);
        }
      }
      patch(this, hostChildren, this.renderState, this.ownerDocument);
      if (portalChildren.length > 0 || this.portalContainer !== undefined) {
        if (this.portalContainer === undefined) {
          this.portalContainer = this.ownerDocument.createElement("div");
          this.portalContainer.setAttribute("data-portal", definition.tag);
          hostPortalContainers.set(this, this.portalContainer);
          portalContainerHosts.set(this.portalContainer, this);
          layerRoot(this.ownerDocument).append(this.portalContainer);
        }
        patch(this.portalContainer, portalChildren, this.portalState, this.ownerDocument);
        if (portalChildren.length === 0 && this.portalContainer !== undefined) {
          hostPortalContainers.delete(this);
          portalContainerHosts.delete(this.portalContainer);
          this.portalContainer.remove();
          this.portalContainer = undefined;
        }
      }
      for (const entry of this.boundParts.values()) {
        if (entry.el !== null && entry.handle !== null) {
          entry.handle.sync(entry.address);
        }
      }
      definition.afterRender?.(this, this.inner as Instance);
    }
  }

  // Property-only accessors: options with no attribute form are plain
  // overrides. Assigned once they take part in every later update, and
  // `undefined` clears them back to the primitive's default.
  const boundProps = new Set(Object.keys(resolvedBindings));
  const eventProps = new Set(Object.keys(definition.events));
  for (const optionName of (primitive as { optionNames?: readonly string[] }).optionNames ?? []) {
    if (boundProps.has(optionName) || eventProps.has(optionName)) continue;
    // Never shadow inherited DOM prototype properties (e.g. `children`, `id`)
    // declared as reserved option names on primitives.
    if (optionName in StrictElement.prototype) continue;
    Object.defineProperty(StrictElement.prototype, optionName, {
      get(this: StrictElement): unknown {
        return this["propertyOverrides"].get(optionName);
      },
      set(this: StrictElement, value: unknown): void {
        if (value === undefined) {
          this["propertyOverrides"].delete(optionName);
        } else {
          this["propertyOverrides"].set(optionName, value);
        }
        if ((this as unknown as { inner: unknown }).inner !== undefined) {
          this.instance.update(this["readOptions"]() as never);
        }
      },
    });
  }

  // Property accessors: a scripted assignment with a faithful string form
  // reflects to the attribute; anything else becomes a property override the
  // reader prefers over the attribute.
  for (const [prop, coercion] of bindingEntries) {
    const attribute = attributeNameFor(prop);
    const codec = codecFor(coercion);
    Object.defineProperty(StrictElement.prototype, prop, {
      get(this: StrictElement): unknown {
        const override = this["propertyOverrides"].get(prop);
        if (override !== undefined) return override;
        if (!this.hasAttribute(attribute)) return defaults[prop];
        const read = codec.read(this.getAttribute(attribute) ?? "");
        // A string the coercion cannot parse is "not given": the default the
        // schema declares answers, exactly as an absent attribute would.
        return read === undefined ? defaults[prop] : read;
      },
      set(this: StrictElement, value: unknown): void {
        if (codec.accepts(value)) {
          this["propertyOverrides"].delete(prop);
          const text = codec.write(value);
          if (text === null) {
            this.removeAttribute(attribute);
          } else {
            this.setAttribute(attribute, text);
          }
        } else {
          this["propertyOverrides"].set(prop, value);
          if ((this as unknown as { inner: unknown }).inner !== undefined) {
            this.instance.update(this["readOptions"]() as never);
          }
        }
      },
    });
  }

  /** The server render: attributes for the props that have them, and the
   * serialized composition inside. */
  function render(props: Record<string, unknown> = {}, _options: { hydrate?: boolean } = {}): string {
    const input: Record<string, unknown> = { ...props };
    for (const callback of Object.keys(definition.events)) {
      delete input[callback];
    }
    const instance = (primitive as (input?: PrimitiveInput<never>) => Instance)(input as never);
    let inner = "";
    const context: StrictElementContext = {
      instance,
      part: (name, children, extraAttrs, address) => partChild(instance, name, children, extraAttrs, address),
      slot: [],
      options: instance.options(),
    };
    for (const child of definition.compose(context)) {
      if (isNode(child)) continue;
      inner += serialize(child);
    }
    instance.dispose();
    let out = "<" + definition.tag;
    if (_options.hydrate === true) out += " hydrate";
    for (const [prop, coercion] of bindingEntries) {
      const value = props[prop];
      if (value === undefined) continue;
      const codec = codecFor(coercion);
      if (!codec.accepts(value)) continue;
      const text = codec.write(value);
      if (text === null) continue;
      out += text === "" ? ` ${attributeNameFor(prop)}` : ` ${attributeNameFor(prop)}="${String(text).replaceAll("&", "&amp;").replaceAll('"', "&quot;")}"`;
    }
    return out + ">" + inner + "</" + definition.tag + ">";
  }

  void 0;
  const constructor = Object.assign(StrictElement, { render }) as typeof StrictElement & {
    tag: string;
    events: Record<string, string>;
    render: (props?: Record<string, unknown>, options?: { hydrate?: boolean }) => string;
  };

  if (hasElementRegistry()) {
    registerElement(definition.tag, constructor as never);
  }
  return constructor as unknown as StrictElementConstructor;
}
