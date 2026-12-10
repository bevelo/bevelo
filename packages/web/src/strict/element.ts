// The strict element runtime: one generic binder from a headless primitive to
// a custom element. The element renders a composition — a function of the
// primitive's parts into the description channel — into the host's light DOM
// with the patching renderer. The same composition serializes for SSR, so the
// client and the server never disagree about structure.
//
// Host children present before connect are captured as the default slot: the
// composition receives them as live nodes and places them where the component
// documents its content. Node identity is stable across renders, so patching
// keeps their place and their focus.
//
// @stable — follows semver.

import { bindPart, propKindOf, unwatched } from "@bevelo/core";
import type {
  BoundPartHandle,
  PartAddress,
  PrimitiveFactory,
  PrimitiveFieldApi,
  PrimitiveInstance,
  PrimitiveOptions,
  AttrValue,
  PropSpec,
} from "@bevelo/core";
import { attributeNameFor, codecFor, createReporter, elementBase, hasElementRegistry, registerElement, reportEvent } from "../runtime/index";
import type { Coercion } from "../runtime/index";
import { layerRoot } from "@bevelo/dom";
import { detachAll, patch, serialize } from "./render";
import type { Rendered, StrictPartDescription, StrictTreeChild } from "./render";
export type { StrictElementDescription, StrictPartDescription, StrictTreeChild } from "./render";

const hostPortalContainers = new WeakMap<HTMLElement, HTMLElement>();
const portalContainerHosts = new WeakMap<HTMLElement, HTMLElement>();

interface FieldEntry {
  readonly instance: object;
  readonly api: PrimitiveFieldApi;
}

const fieldHosts = new WeakMap<Element, FieldEntry>();

/** Marks a field element, so the controls rendered inside it are named by its label. */
export function provideField(host: Element, instance: object, api: PrimitiveFieldApi): void {
  fieldHosts.set(host, { instance, api });
}

/** The nearest field element around a host. */
function fieldAround(host: Element): FieldEntry | undefined {
  for (let node = host.parentElement; node !== null; node = node.parentElement) {
    const entry = fieldHosts.get(node);
    if (entry !== undefined) return entry;
  }
  return undefined;
}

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

/** Element members an option of the same name must never replace with an attribute accessor. */
const RESERVED_MEMBERS = new Set([
  "attributes",
  "children",
  "classList",
  "className",
  "dataset",
  "innerHTML",
  "outerHTML",
  "shadowRoot",
  "style",
  "textContent",
]);

/**
 * The attribute bindings: one per scalar option the schema declares, plus the
 * explicit entries, which win (they give a string form to a `value` option
 * whose kind the schema cannot type, such as a select's `value`).
 */
function resolveBindings(
  primitive: { readonly schema?: Partial<Record<string, PropSpec>> },
  explicit?: Record<string, Coercion>,
): Record<string, Coercion> {
  const bindings: Record<string, Coercion> = {};
  for (const [name, spec] of Object.entries(primitive.schema ?? {})) {
    if (spec === undefined || RESERVED_MEMBERS.has(name)) continue;
    const coercion = coercionFromSpec(spec);
    if (coercion !== undefined) {
      bindings[name] = coercion;
    }
  }
  return { ...bindings, ...explicit };
}

export interface StrictElementContext {
  /** The live primitive instance. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly instance: PrimitiveInstance<any, any, any>;
  /** One part's description node, with children inside. */
  part<Input extends Record<string, unknown>>(name: string, children?: readonly StrictTreeChild[], extraAttrs?: StrictPartExtraAttrs<Input>, address?: number | { index?: number; scope?: string }): StrictPartDescription | null;
  /** The captured default-slot nodes (children without a `slot` attribute), in document order. */
  readonly slot: readonly Node[];
  /** The captured children whose `slot` attribute names `name`, in document order. */
  slotted(name: string): readonly Node[];
  /** The connected host element; undefined while rendering on a server. */
  readonly host: HTMLElement | undefined;
  /** Read of the current option values after attribute folding. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly options: any;
}

/** What a form-associated element submits under its `name`: nothing, one entry, or one entry per item. */
export type FormValue = string | File | readonly (string | File)[] | null;

export interface FormAssociation {
  /** The value the host submits, read from the live instance after every render. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly value: (instance: PrimitiveInstance<any, any, any>) => FormValue;
  /**
   * Whether the inner native control's constraint validity counts. Off when
   * the native control does not hold the value (a file input fed by a drop
   * zone).
   */
  readonly nativeValidity?: boolean;
}

export interface DefineStrictElementOptions<Events extends Record<string, string> = Record<string, string>> {
  readonly tag: string;
  /** Prop name -> attribute coercion; when omitted, derived from `primitive.schema`. */
  readonly bindings?: Record<string, Coercion>;
  /** Callback prop -> DOM event name. */
  readonly events: Events;
  /**
   * Makes the element a form-associated custom element: the host submits
   * `value` under its own `name`, `form.reset()` rebuilds the instance from its
   * defaults, a disabled fieldset disables it, and validity mirrors the inner
   * native control plus the `required` and `invalid` options. The primitive does
   * not receive `name`, so its inner controls never submit a second copy.
   */
  readonly form?: FormAssociation;
  /** The composition: parts and state in, description tree out. */
  readonly compose: (context: StrictElementContext) => readonly StrictTreeChild[];
  /** Constant options folded into every read — platform functions and static
   * wiring the attribute channel cannot carry. Host attributes win on a clash. */
  readonly extraOptions?: Record<string, unknown>;
  /**
   * Content options a named slot can fill: option name -> slot name. When the
   * host leaves the option unset and authors `<x slot="name">` children, the
   * option holds those nodes, so the primitive sees the content as present and
   * the composition places it like a description list.
   */
  readonly slots?: Record<string, string>;
  /**
   * Host-only properties the composition reads through `host` (a row
   * renderer, say) that are not primitive options. Assigning one re-renders.
   */
  readonly properties?: readonly string[];
  /** Adjusts a report's arguments before the host's callback and the DOM event
   * see them — the primitive's details object becomes the reason string the
   * element contract carries, for one. */
  readonly mapReport?: (callback: string, args: readonly unknown[]) => readonly unknown[];
  /**
   * The element's `api`: the primitive's, plus the methods only the element can
   * answer (focusing its own nodes, say). Built once per connected instance;
   * `refresh` re-reads the options after the api changes element-owned state.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly extendApi?: (api: any, host: HTMLElement, refresh: () => void) => object;
  /**
   * DOM effects that need the rendered tree, run once after the first render:
   * a measurement or gesture binding that patches cannot express. The return is
   * the cleanup, run on disconnect.
   */
  readonly bind?: (
    host: HTMLElement,
    instance: StrictElementContext["instance"],
    context: { readonly slot: readonly Node[] },
  ) => void | (() => void);
  /**
   * Runs after every render, portalled or not: the layer sync a modal panel
   * needs, driven with the panel's attributes already patched.
   */
  readonly afterRender?: (host: HTMLElement, instance: StrictElementContext["instance"]) => void;
  /**
   * Derives the options the primitive receives from the ones the host gave:
   * element-level props (a `side` beside `placement`, an `items` list) folded
   * into the primitive's own, and element-owned state a wrapper keeps beside the
   * primitive. `host` and `instance` are undefined on a server render and on
   * the first read before the instance exists; `refresh` re-reads the options
   * after that element-owned state changes.
   */
  readonly mapOptions?: (
    options: Record<string, unknown>,
    host: HTMLElement | undefined,
    instance: StrictElementContext["instance"] | undefined,
    refresh: () => void,
  ) => Record<string, unknown>;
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

type StrictPartExtraValue<Key> = Key extends "tag"
  ? string
  : Key extends "key"
    ? string | number
    : Key extends "on"
      ? never
      : Key extends `on${string}`
        ? AttrValue | ((event: Event) => void)
        : AttrValue;

/** Extra values accepted when composing one part. `tag` and `key` are renderer metadata, `onX` chains a listener, and every other key is a scalar DOM attribute. */
export type StrictPartExtraAttrs<Input extends Record<string, unknown>> = {
  [Key in keyof Input]: StrictPartExtraValue<Key>;
};

function isAttrValue(value: unknown): value is AttrValue {
  return value === null || value === undefined || typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

/** Content an option or slot holds, as children: a list spreads, a single value wraps, nothing is empty. */
export function asChildren(value: unknown): StrictTreeChild[] {
  if (value === undefined || value === null || value === false || value === "") return [];
  if (Array.isArray(value)) return [...(value as readonly StrictTreeChild[])];
  return [value as StrictTreeChild];
}

/** Marks a description to render under the layer root instead of under its parent. */
export function portalled<T extends StrictTreeChild>(child: T): T {
  if (child !== null && typeof child === "object") {
    (child as { portal?: boolean }).portal = true;
  }
  return child;
}

/** Whether content is present: a non-empty list or any value besides empty ones. */
export function hasContent(value: unknown): boolean {
  return asChildren(value).length > 0;
}

/** Parts matching `[data-part="${part}"]` (or custom selector) owned directly by `root` (excluding nested `ownerTag`). */
export function ownParts(root: HTMLElement, part: string, ownerTag?: string): HTMLElement[] {
  const nodes = [...root.querySelectorAll<HTMLElement>(`[data-part="${part}"]`)];
  return ownerTag === undefined ? nodes : nodes.filter((el) => el.closest(ownerTag) === root);
}

/** Creates a per-host WeakMap-backed state accessor. */
export function createHostState<Host extends HTMLElement, State>(
  init: (host: Host) => State,
): (host: Host) => State {
  const states = new WeakMap<HTMLElement, State>();
  return (host: Host) => {
    let state = states.get(host);
    if (state === undefined) {
      state = init(host);
      states.set(host, state);
    }
    return state;
  };
}

/** Syncs element attributes while leaving host-authored attributes intact. */
export function writeControlledAttrs(
  target: Element,
  wanted: Record<string, string | undefined>,
  written: WeakMap<Element, Map<string, string>>,
): void {
  let mine = written.get(target);
  if (mine === undefined) {
    mine = new Map<string, string>();
    written.set(target, mine);
  }
  for (const [name, value] of Object.entries(wanted)) {
    const current = target.getAttribute(name);
    const ours = mine.get(name);
    if (current !== null && current !== ours) continue;
    if (value === undefined) {
      if (ours !== undefined) target.removeAttribute(name);
      mine.delete(name);
    } else {
      target.setAttribute(name, value);
      mine.set(name, value);
    }
  }
}

/** Dispatches a bubbling, composed CustomEvent from a host element. */
export function emitHostEvent(host: HTMLElement, name: string, detail: unknown): void {
  host.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
}

/** Visible text of a node, skipping `aria-hidden="true"` subtrees. */
export function visibleElementText(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? "";
  if (node instanceof Element && node.getAttribute("aria-hidden") === "true") return "";
  let text = "";
  for (const child of node.childNodes) text += visibleElementText(child);
  return text;
}

function isNamedSlot(node: Node): node is Element {
  return node.nodeType === 1 && (node as Element).hasAttribute("slot");
}

function isNode(value: unknown): value is Node {
  return typeof Node !== "undefined" && value instanceof Node;
}

/** Builds the description node for one part: tag, attrs and listeners the
 * primitive wrote, with the composition's children inside. */
export function partChild<Input extends Record<string, unknown>>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  instance: PrimitiveInstance<any, any, any>,
  name: string,
  children: readonly StrictTreeChild[] = [],
  extraAttrs?: StrictPartExtraAttrs<Input>,
  address?: number | { index?: number; scope?: string },
): StrictPartDescription | null {
  const part = instance.part(name, address);
  if (part === undefined) return null;
  const attrs: Record<string, AttrValue> = {};
  const chained: Record<string, (event: Event) => void> = {};
  let tag = part.tag;
  let explicitKey: string | number | undefined;
  for (const [key, value] of Object.entries(extraAttrs ?? {})) {
    if (key === "tag" && typeof value === "string") {
      tag = value;
    } else if (key === "key" && (typeof value === "string" || typeof value === "number")) {
      explicitKey = value;
    } else if (/^on[A-Za-z]/.test(key) && typeof value === "function") {
      chained[key.slice(2).toLowerCase()] = value as (event: Event) => void;
    } else {
      if (isAttrValue(value)) attrs[key] = value;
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
    tag,
    ...(part.portal === true ? { portal: true } : {}),
    key: explicitKey ?? (addressKey === undefined ? `${name}:${addressObj?.scope ?? ""}` : `${name}:${addressKey}`),
    attrs: { ...part.attrs, ...attrs },
    on,
    children,
  };
}

/** A `container` property: where the element portals its overlay parts instead of the layer root. */
export interface PortalContainerProperty {
  container: HTMLElement | (() => HTMLElement | undefined) | undefined;
}

function portalTargetOf(host: HTMLElement): HTMLElement | undefined {
  const given = (host as Partial<PortalContainerProperty>).container;
  return typeof given === "function" ? given() : given;
}

/** The DOM event detail a report carries: nothing is `null`, one argument is itself, more are the list. */
export type ReportDetail<Callback> = Callback extends (...args: infer Args) => unknown
  ? Args extends [] ? null : Args extends [infer One] ? One : Args
  : unknown;

/** Event name -> `CustomEvent` with the detail of the callback it reports. */
export type StrictEventMap<Options, Events extends Record<string, string>> = {
  [Callback in keyof Events as Events[Callback]]: CustomEvent<
    Callback extends keyof Options ? ReportDetail<NonNullable<Options[Callback]>> : unknown
  >;
};

/** The primitive's options as element properties, minus names `HTMLElement` (or the element itself) already owns. */
export type StrictElementProps<Options, Owned extends PropertyKey = never> = {
  -readonly [Key in Exclude<keyof Options, keyof HTMLElement | Owned>]: Options[Key] | undefined;
};

/** Public instance shape for elements created by `defineStrictElement`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface StrictElementInstance<Api = any, EventMap = Record<never, never>> extends HTMLElement {
  hydrated: boolean;
  readonly instance: Omit<PrimitiveInstance<PrimitiveOptions, unknown, unknown>, "api"> & {
    readonly api: Api;
  };
  readonly api: Api;
  addEventListener<Name extends keyof EventMap & string>(
    type: Name,
    listener: (this: this, event: EventMap[Name]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener<Name extends keyof HTMLElementEventMap>(
    type: Name,
    listener: (this: this, event: HTMLElementEventMap[Name]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<Name extends keyof EventMap & string>(
    type: Name,
    listener: (this: this, event: EventMap[Name]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener<Name extends keyof HTMLElementEventMap>(
    type: Name,
    listener: (this: this, event: HTMLElementEventMap[Name]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

/** The form-associated surface a form control element adds. @experimental */
export interface StrictFormControl {
  readonly form: HTMLFormElement | null;
  readonly validity: ValidityState | undefined;
  readonly validationMessage: string;
  readonly willValidate: boolean;
  checkValidity(): boolean;
  reportValidity(): boolean;
}

/** The instance type of the element `defineStrictElement` returns for a primitive. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type StrictElementOf<Factory, Events extends Record<string, string>, Owned extends PropertyKey = never> =
  Factory extends PrimitiveFactory<infer Options, any, infer Api>
    ? StrictElementInstance<Api, StrictEventMap<Options, Events>> & StrictElementProps<Options, Owned>
    : StrictElementInstance;

/** The typed event map of an element class: `StrictElementEvents<typeof UiSelectElement>["bevelo-change"]`. */
export type StrictElementEvents<Constructor> = Constructor extends { new (): infer Instance }
  ? Instance extends StrictElementInstance<unknown, infer EventMap> ? EventMap : never
  : never;

/** Public constructor shape for elements created by `defineStrictElement`. */
export interface StrictElementConstructor<Instance extends HTMLElement = StrictElementInstance> {
  new (): Instance;
  readonly tag: string;
  readonly observedAttributes: readonly string[];
  readonly events: Record<string, string>;
  readonly formAssociated: boolean;
  /** The primitive the element wraps. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly primitive: PrimitiveFactory<any, any, any>;
  render(props?: Record<string, unknown>, options?: { hydrate?: boolean }): string;
}

/**
 * The class `defineStrictElement` returns for a primitive, its event table and
 * its form association. Spelled out as an annotation where the inferred type
 * would name a module the primitive's package does not export.
 */
export type StrictElementClass<
  Factory,
  Events extends Record<string, string>,
  Form extends FormAssociation | undefined = undefined,
> = StrictElementConstructor<
  Form extends FormAssociation
    ? StrictElementOf<Factory, Events, keyof StrictFormControl> & StrictFormControl
    : StrictElementOf<Factory, Events>
>;

function toFormData(name: string, value: FormValue): string | File | FormData | null {
  if (value === null || typeof value === "string" || !Array.isArray(value)) return value as string | File | null;
  const data = new FormData();
  for (const entry of value as readonly (string | File)[]) data.append(name, entry);
  return data;
}

function isEmptyFormValue(value: FormValue): boolean {
  return value === null || value === "" || (Array.isArray(value) && value.length === 0);
}

const NATIVE_CONTROL = "input:not([type='hidden']), textarea, select";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function defineStrictElement<
  Factory extends PrimitiveFactory<any, any, any>,
  const Events extends Record<string, string> = Record<never, string>,
  const Form extends FormAssociation | undefined = undefined,
>(
  primitive: Factory,
  definition: DefineStrictElementOptions<Events> & { readonly form?: Form },
): StrictElementClass<Factory, Events, Form> {
  type Instance = PrimitiveInstance<PrimitiveOptions, unknown, unknown>;
  const resolvedBindings = resolveBindings(primitive, definition.bindings);
  if (definition.form !== undefined) {
    // The form owner and validity are the host's own (ElementInternals); the
    // primitive's `form` option names an inner control's form, which no longer
    // submits anything.
    delete resolvedBindings.form;
  }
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
    static readonly events: Record<string, string> = definition.events;
    static readonly formAssociated = definition.form !== undefined;
    static readonly primitive = primitive;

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
      if (definition.extendApi === undefined) return this.inner.api;
      if (this.extendedApi?.inner !== this.inner) {
        this.extendedApi = { inner: this.inner, api: definition.extendApi(this.inner.api, this, this.refreshOptions) };
      }
      return this.extendedApi.api;
    }
    private extendedApi: { readonly inner: Instance; readonly api: object } | undefined;

    /** Re-reads the options into the live instance, for state `mapOptions` holds. */
    private readonly refreshOptions = (): void => {
      if (this.inner === undefined) return;
      this.instance.update(this.readOptions());
      // The state may live beside the options, so the composition runs even
      // when the primitive saw nothing change.
      this.renderNow();
    };
    private unsubscribe: (() => void) | undefined;
    private readonly renderState: RenderState = { children: [] };
    private readonly portalState: RenderState = { children: [] };
    private portalContainer: HTMLElement | undefined;
    private slotNodes: Node[] = [];
    private slotCaptured = false;
    private readonly internals: ElementInternals | undefined;
    private formDisabled = false;

    constructor() {
      super();
      if (definition.form !== undefined && typeof this.attachInternals === "function") {
        this.internals = this.attachInternals();
      }
    }

    get form(): HTMLFormElement | null {
      return this.internals?.form ?? null;
    }

    get validity(): ValidityState | undefined {
      return this.internals?.validity;
    }

    get validationMessage(): string {
      return this.internals?.validationMessage ?? "";
    }

    get willValidate(): boolean {
      return this.internals?.willValidate ?? false;
    }

    checkValidity(): boolean {
      return this.internals?.checkValidity?.() ?? true;
    }

    reportValidity(): boolean {
      return this.internals?.reportValidity?.() ?? true;
    }

    formDisabledCallback(disabled: boolean): void {
      this.formDisabled = disabled;
      if (this.inner !== undefined) this.instance.update(this.readOptions());
    }

    formResetCallback(): void {
      if (this.inner === undefined) return;
      const nodes = this.slotNodes;
      this.teardown();
      this.slotNodes = nodes;
      this.slotCaptured = true;
      this.connectedCallback();
    }

    private syncForm(): void {
      const form = definition.form;
      if (form === undefined || this.inner === undefined) return;
      const value = form.value(this.inner);
      const name = this.getAttribute("name") ?? "";
      this.internals?.setFormValue?.(toFormData(name, value));
      if (this.internals?.setValidity === undefined) return;
      const options = this.inner.options() as { required?: unknown; invalid?: unknown; errorMessage?: unknown };
      const control = this.querySelector<HTMLInputElement>(NATIVE_CONTROL) ?? undefined;
      const native = form.nativeValidity === false ? undefined : control?.validity;
      const message = typeof options.errorMessage === "string" && options.errorMessage !== "" ? options.errorMessage : undefined;
      if (native !== undefined && !native.valid) {
        this.internals.setValidity(native, control?.validationMessage || message || "Invalid value", control);
      } else if (options.required === true && isEmptyFormValue(value)) {
        this.internals.setValidity({ valueMissing: true }, message ?? "Please fill out this field.", control);
      } else if (options.invalid === true) {
        this.internals.setValidity({ customError: true }, message ?? "Invalid value", control);
      } else {
        this.internals.setValidity({});
      }
    }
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
        primitive(this.readOptions()),
      );
      this.inner.keep();
      this.unsubscribe = (this.inner as Instance).subscribe(() => this.renderNow());
      this.renderNow();
      if (definition.bind !== undefined && this.bindingCleanup === undefined) {
        const cleanup = definition.bind(this, this.inner as Instance, {
          slot: this.slotNodes.filter((node) => !isNamedSlot(node)),
        });
        if (typeof cleanup === "function") this.bindingCleanup = cleanup;
      }
      if (focusedPath !== undefined) {
        const root = this.firstElementChild;
        const target = root === null ? undefined : elementAt(root, focusedPath);
        target?.focus();
      }
    }

    disconnectedCallback(): void {
      const nodes = this.slotNodes;
      this.teardown();
      for (const node of nodes) {
        this.append(node);
      }
    }

    private teardown(): void {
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
      this.slotCaptured = false;
      this.slotNodes = [];
      this.hydrated = false;
    }

    attributeChangedCallback(): void {
      if (this.inner === undefined) return;
      this.instance.update(this.readOptions());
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
      for (const [option, slotName] of Object.entries(definition.slots ?? {})) {
        if (out[option] !== undefined) continue;
        const nodes = this.slotNodes.filter((node) => isNamedSlot(node) && node.getAttribute("slot") === slotName);
        if (nodes.length > 0) out[option] = nodes;
      }
      if (definition.form !== undefined) {
        out.name = undefined;
        if (this.formDisabled) out.disabled = true;
      }
      return definition.mapOptions === undefined ? out : definition.mapOptions(out, this, this.inner, this.refreshOptions);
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
      const field = fieldAround(this);
      return {
        instance,
        part: (name, children, extraAttrs, address) => {
          const child = partChild(instance, name, children, extraAttrs, address);
          if (child !== null) {
            // A control inside a field with no name of its own is named and described by it.
            if (field !== undefined && field.instance !== instance) {
              Object.assign(child.attrs, field.api.linksFor(child.tag, child.attrs));
            }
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
          return child;
        },
        slot: this.slotNodes.filter((node) => !isNamedSlot(node)),
        host: this,
        slotted: (name) => this.slotNodes.filter((node) => isNamedSlot(node) && node.getAttribute("slot") === name),
        options: instance.options(),
      };
    }

    // A part's ref binds it during `patch`, and a binding may notify the
    // instance at once; that render waits for the running one to finish,
    // because a nested `patch` would reconcile against stale children and
    // append a second tree.
    private rendering = false;
    private renderAgain = false;

    renderNow(): void {
      if (this.rendering) {
        this.renderAgain = true;
        return;
      }
      this.rendering = true;
      try {
        do {
          this.renderAgain = false;
          this.renderOnce();
        } while (this.renderAgain);
      } finally {
        this.rendering = false;
      }
    }

    private renderOnce(): void {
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
          (portalTargetOf(this) ?? layerRoot(this.ownerDocument)).append(this.portalContainer);
        } else {
          const target = portalTargetOf(this);
          if (target !== undefined && this.portalContainer.parentNode !== target) target.append(this.portalContainer);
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
      this.syncForm();
    }
  }

  // Property-only accessors: options with no attribute form are plain
  // overrides. Assigned once they take part in every later update, and
  // `undefined` clears them back to the primitive's default. A reported
  // callback (`onChange`) is stored the same way; the reporter calls it before
  // dispatching the DOM event.
  const boundProps = new Set(Object.keys(resolvedBindings));
  for (const optionName of (primitive as { optionNames?: readonly string[] }).optionNames ?? []) {
    if (boundProps.has(optionName)) continue;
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
          this.instance.update(this["readOptions"]());
        }
      },
    });
  }

  for (const name of definition.properties ?? []) {
    const values = new WeakMap<object, unknown>();
    Object.defineProperty(StrictElement.prototype, name, {
      get(this: StrictElement): unknown {
        return values.get(this);
      },
      set(this: StrictElement, value: unknown): void {
        values.set(this, value);
        this.renderNow();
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
            this.instance.update(this["readOptions"]());
          }
        }
      },
    });
  }

  /** The server render: attributes for the props that have them, and the
   * serialized composition inside. */
  function render(props: Record<string, unknown> = {}, _options: { hydrate?: boolean } = {}): string {
    const given: Record<string, unknown> = { ...props };
    for (const callback of Object.keys(definition.events)) {
      delete given[callback];
    }
    const input = definition.mapOptions === undefined ? given : definition.mapOptions(given, undefined, undefined, () => {});
    const instance = primitive(input);
    let inner = "";
    const context: StrictElementContext = {
      instance,
      part: (name, children, extraAttrs, address) => partChild(instance, name, children, extraAttrs, address),
      slot: [],
      host: undefined,
      slotted: () => [],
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
    registerElement(definition.tag, constructor);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return constructor as any;
}
