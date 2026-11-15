// The primitive layer: the kit's behaviour, without the kit's DOM.
//
// A generated wrapper owns its root element: the core component creates a
// <button>, a <input>, a <div>, and the adapter inserts it. That is the whole
// point of the kit, but it is also a closed door: a host that wants an <a> that
// presses like a button, a <li> that behaves like a checkbox, or one element
// that is both its own control and the kit's control, has no way to say so.
// This module is that door.
//
// Three decisions shape it:
//
// 1. The instance stays the source of truth. A primitive still creates a real
//    component instance, so the machine, the api, the listeners and every
//    accessibility behaviour are the kit's own. Nothing is reimplemented here;
//    the host element borrows them.
//
// 2. The root description is the part contract. A component's view() returns one
//    root description: its tag, its attributes and its listeners. Core patches
//    the element from it, and this module reads it back off the element (the
//    renderer keeps the current description on the node it owns). That gives the
//    host exactly what the component puts on its root - ARIA, data-state,
//    listeners - without a second declaration that could drift.
//
//    A part other than the root is the element the component rendered for it:
//    anything under the instance's element carrying data-part="<name>". Its
//    attributes and listeners are read off that element exactly as the root's
//    are, so a host that owns a slider's thumb gets the thumb's own role, value
//    attributes and listeners, not the root's. The marker is core's contract,
//    not this module's: anything that names its parts can be taken over part by
//    part, and no component list lives here.
//
// 3. Attributes become React props, listeners become React event props. A host
//    spreads them on its own element, so the names have to be the ones React
//    writes: class -> className, tabindex -> tabIndex, style text -> an object,
//    aria-*/data-* as they are, and click -> onClick. The wrapped listeners
//    pass the native event through, so details.source stays "mouse"/"keyboard"
//    rather than becoming "programmatic" (a React synthetic event is not an
//    instance of MouseEvent).
//
// 4. The component's content is the fallback content. A host that owns a part
//    and writes no children gets the content the component rendered for that
//    part (a thumb, a progress value, a button's label), mapped through the same
//    description-to-React path the server render uses. The precedence is: host
//    children win, then the part's own content, then nothing. A host that wants
//    an empty part writes children: null, which is content it chose.
//
// The default wrapper path does not use any of this: a component without a
// render prop is still the generated component it was. This is the escape hatch,
// and it costs what an escape hatch costs.
//
// What this layer does not do, so a host picks it for the right component:
//
// - The instance's element is not inserted, so its inner DOM is not on screen.
//   A part's element is not moved either: the host renders an element of its own
//   and the kit's attributes and listeners land on it. That is what a part the
//   host wants to own needs, but the host also owns the composition: it places
//   the parts in order, because this module never renders the component's tree
//   around them.
// - A part's content is the component's own content for that element only; the
//   rest of the component's markup is not reproduced. Host React content still
//   reaches the component through its slot, not through here.
// - A duplicate part name resolves to the first match in document order, and a
//   part that lives in a portal (an overlay's panel) is found through the
//   description rather than the live element, so it carries the description's
//   attributes and listeners rather than whatever is attached to that node.
// - A listener React has no event prop for is attached through the root's ref
//   only; a part has no ref of its own, so such a listener is dropped for a
//   non-root part.
// - Prop changes reach the part props one commit late (the instance patches its
//   own DOM in a layout effect; the observer re-renders before paint). A test
//   asserting the host element after a sync rerender should flush a microtask.

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import type {
  ComponentPropsWithRef,
  ComponentType,
  CSSProperties,
  ElementType,
  ReactNode,
  Ref,
} from "react";
import type {
  AttrValue,
  Child,
  ComponentInstance,
  Description,
  PropSpec,
  PropsOf,
} from "@ui-kit/core";
import type { ComponentFactory } from "./use-component";
import { useComponent, useIsomorphicLayoutEffect } from "./use-component";
import { descriptionNodes, reactAttributes } from "./describe";

type Schema = Record<string, PropSpec<unknown, readonly string[]>>;

/**
 * The state a primitive reads off its root element.
 *
 * The kit says everything important about itself in attributes: data-state for
 * the machine, aria-* for what a screen reader hears, data-* flags for CSS. A
 * snapshot of exactly those is what a render function wants, and it is derived
 * from the live element rather than stored in React state, so it cannot disagree
 * with the DOM the user sees. Missing attributes read as false / undefined, so a
 * host can write state.pending without an existence check.
 *
 * Every other data-* attribute is included as well, camelCased, so a component
 * that adds a flag (data-percent, data-attached) needs no change here.
 */
export interface PrimitiveState {
  /** data-state, the machine's name for the current state. */
  readonly state: string | undefined;
  readonly disabled: boolean;
  /** The button-style pending state (data-pending / data-state="pending"). */
  readonly pending: boolean;
  readonly busy: boolean;
  readonly open: boolean;
  readonly pressed: boolean | "mixed";
  readonly checked: boolean | "mixed";
  readonly selected: boolean;
  readonly expanded: boolean;
  /** A field's current value (aria-valuenow prefers the typed value attribute). */
  readonly value: string | undefined;
  /** Any further data-* flag or value, camelCased. */
  readonly [key: string]: unknown;
}

/**
 * What a render function receives as its first argument: the props to spread on
 * its own element.
 *
 * It is deliberately open (unknown values, a ref): the tag is the host's
 * choice, so the adapter cannot name the element's prop types. A host that wants
 * the typing of a particular element writes the tag in the render function and
 * spreads this; PartProps<Tag, State> is the closed version for a component that
 * knows its tag.
 */
export interface PartElementProps<_State = PrimitiveState> {
  // Deliberately open: a render function spreads these on a tag the kit does not
  // know, so the values are the element's own props and checking them against one
  // tag's types here would refuse the tag the host chose. The ref is in this bag
  // too (it is written at runtime): a typed ref would not be assignable to every
  // tag's own ref type.
  [key: string]: unknown;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  children?: ReactNode;
}

/**
 * The props one part accepts: the element's own, plus the two channels a host
 * uses to replace the part's content or its element.
 *
 * Separate from PartElementProps because a function child is a kit idea, not an
 * element attribute: a function spread on an <a> would be a React warning.
 */
export type PartHostProps<State = PrimitiveState> = Omit<PartElementProps<State>, "children"> & {
  children?: ReactNode | ((state: State) => ReactNode);
  render?: RenderProp<PartElementProps<State>, State> | undefined;
};

/** The props a component built on the primitive layer inherits. */
export type PartProps<Tag extends ElementType = "div", State = PrimitiveState> = Omit<
  ComponentPropsWithRef<Tag>,
  "children" | "ref"
> & {
  children?: ReactNode | ((state: State) => ReactNode);
  render?: RenderProp<PartElementProps<State>, State>;
  ref?: ComponentPropsWithRef<Tag>["ref"];
};

/** A function that replaces a part's element: (props, state) => ReactNode. */
export type RenderProp<TProps = PartElementProps, TState = PrimitiveState> = (
  props: TProps,
  state: TState,
) => ReactNode;

/** What a part renderer is given besides its own props. */
export interface PartContext<Handle extends PrimitiveHandle = PrimitiveHandle> {
  readonly handle: Handle;
  readonly state: PrimitiveState;
  readonly api: Handle["api"];
  /** The part's name, as declared in createParts. */
  readonly name: string;
}

/** A renderer for one part, as createParts takes it. */
export type PartRenderer<
  Props extends object,
  Handle extends PrimitiveHandle = PrimitiveHandle,
> = (props: Props, context: PartContext<Handle>) => ReactNode;

/** A component-like part: its renderer's props plus an optional handle. */
export type PartComponent<Props, Handle extends PrimitiveHandle> = (
  props: Props & { readonly handle?: Handle | undefined },
) => ReactNode;

/** The set of part components createParts returns. */
export type Parts<Renderers> = {
  [Name in keyof Renderers]: Renderers[Name] extends PartRenderer<infer Props, infer Handle>
    ? PartComponent<Props, Handle>
    : never;
};

/**
 * One instance, kept alive by the hook, plus what a host element needs from it.
 *
 * instance is undefined on a server render: there is no DOM to own there, and
 * props/state are derived from the component's description instead, which is the
 * same markup the generated wrapper serialises.
 */
export interface PrimitiveHandle<
  Schema_ extends Schema = Record<string, PropSpec<unknown, readonly string[]>>,
  Api = unknown,
> {
  readonly instance: ComponentInstance<Schema_, Api> | undefined;
  readonly props: PartElementProps<PrimitiveState>;
  readonly state: PrimitiveState;
  readonly api: Api | undefined;
}

// ---------------------------------------------------------------------------
// The live description: how a part's props are read off the rendered element
// ---------------------------------------------------------------------------

/**
 * The symbol the DOM renderer stores a node's current description under.
 *
 * It is a private detail of @ui-kit/core's renderer, so this module reads it
 * defensively: if the description cannot be found the component's own describe()
 * pass is used instead. That is the same fallback a server render takes, so a
 * host still gets a correct first paint (the listeners then come from the
 * described pass rather than the live element).
 */
const DESCRIPTION_SYMBOL = "ui-kit.desc.description";

function descriptionOf(element: Element): Description | undefined {
  for (const symbol of Object.getOwnPropertySymbols(element)) {
    if (symbol.description === DESCRIPTION_SYMBOL) {
      return (element as unknown as Record<symbol, Description | undefined>)[symbol];
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Native event type -> the React prop name that carries it
// ---------------------------------------------------------------------------

/**
 * The React event prop for a native event type.
 *
 * React's onFocus/onBlur are native focusin/focusout (they bubble), so focusin
 * maps to onFocus rather than onFocusIn, which React does not accept. Anything
 * not listed here is attached natively through the element's ref, so a component
 * that binds a custom event keeps working.
 */
const REACT_EVENTS: Readonly<Record<string, string>> = {
  abort: "onAbort",
  animationend: "onAnimationEnd",
  animationiteration: "onAnimationIteration",
  animationstart: "onAnimationStart",
  beforeinput: "onBeforeInput",
  blur: "onBlur",
  click: "onClick",
  compositionend: "onCompositionEnd",
  compositionstart: "onCompositionStart",
  compositionupdate: "onCompositionUpdate",
  contextmenu: "onContextMenu",
  copy: "onCopy",
  cut: "onCut",
  dblclick: "onDoubleClick",
  drag: "onDrag",
  dragend: "onDragEnd",
  dragenter: "onDragEnter",
  dragleave: "onDragLeave",
  dragover: "onDragOver",
  dragstart: "onDragStart",
  drop: "onDrop",
  focus: "onFocus",
  focusin: "onFocus",
  focusout: "onBlur",
  gotpointercapture: "onGotPointerCapture",
  input: "onInput",
  keydown: "onKeyDown",
  keypress: "onKeyPress",
  keyup: "onKeyUp",
  load: "onLoad",
  lostpointercapture: "onLostPointerCapture",
  mousedown: "onMouseDown",
  mouseenter: "onMouseEnter",
  mouseleave: "onMouseLeave",
  mousemove: "onMouseMove",
  mouseout: "onMouseOut",
  mouseover: "onMouseOver",
  mouseup: "onMouseUp",
  paste: "onPaste",
  pointercancel: "onPointerCancel",
  pointerdown: "onPointerDown",
  pointerenter: "onPointerEnter",
  pointerleave: "onPointerLeave",
  pointermove: "onPointerMove",
  pointerout: "onPointerOut",
  pointerover: "onPointerOver",
  pointerup: "onPointerUp",
  reset: "onReset",
  scroll: "onScroll",
  select: "onSelect",
  submit: "onSubmit",
  toggle: "onToggle",
  transitionend: "onTransitionEnd",
  wheel: "onWheel",
};

/** A React synthetic event, as far as this module needs to know it. */
type ReactLikeEvent = Event & { nativeEvent?: Event };

// ---------------------------------------------------------------------------
// The store: re-render when the component changes its DOM
// ---------------------------------------------------------------------------

/**
 * A subscription to one component's DOM.
 *
 * The instance is the source of truth and it patches its own element; React only
 * needs to know when that happened. The renderer replaces the node's
 * description on every patch, so a new description object is the signal. A
 * MutationObserver sees every patch, and the wrapped listeners above call sync()
 * themselves so a host that reads handle.state right after a click (inside act,
 * before the observer's microtask) sees the new state.
 */
interface PartStore {
  subscribe(listener: () => void): () => void;
  version(): number;
  /** Notifies only when the element's description changed. */
  sync(): void;
  /**
   * Starts comparing the marked part elements as well as the root.
   *
   * Called the first time a host asks for a part other than the root: scanning
   * the subtree costs a walk, and a host that never names a part (the wrapper's
   * render path, a flat control) should not pay for one on every patch.
   */
  watchParts(): void;
}

/** One part element and the description it carried at the last sync. */
type PartEntry = readonly [Element, Description | undefined];

/** The marked parts under a root, in document order. */
function partEntries(root: Element): PartEntry[] {
  const entries: PartEntry[] = [];
  for (const element of root.querySelectorAll("[data-part]")) {
    entries.push([element, descriptionOf(element)]);
  }
  return entries;
}

function partEntriesChanged(previous: readonly PartEntry[], next: readonly PartEntry[]): boolean {
  if (previous.length !== next.length) {
    return true;
  }
  for (let index = 0; index < next.length; index += 1) {
    const [element, description] = next[index] as PartEntry;
    const [wasElement, wasDescription] = previous[index] as PartEntry;
    if (element !== wasElement || description !== wasDescription) {
      return true;
    }
  }
  return false;
}

function createPartStore(element: HTMLElement | undefined): PartStore {
  let version = 0;
  let current = element === undefined ? undefined : descriptionOf(element);
  // A part is a node the renderer patches like any other, so its description is
  // replaced on every patch; a host that patches a part element itself changes
  // the node instead. Comparing both is what makes a part re-render. Off until a
  // part is asked for, so a root-only host pays nothing.
  let trackParts = false;
  let parts: readonly PartEntry[] = [];
  const listeners = new Set<() => void>();
  let observer: MutationObserver | undefined;

  const notify = (): void => {
    version += 1;
    for (const listener of [...listeners]) {
      listener();
    }
  };

  const sync = (): void => {
    if (element === undefined) {
      return;
    }
    let changed = false;
    const next = descriptionOf(element);
    if (next !== current) {
      current = next;
      changed = true;
    }
    if (trackParts) {
      const nextParts = partEntries(element);
      if (partEntriesChanged(parts, nextParts)) {
        parts = nextParts;
        changed = true;
      }
    }
    if (!changed) {
      return;
    }
    notify();
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      if (element !== undefined && observer === undefined) {
        observer = new MutationObserver(sync);
        observer.observe(element, {
          attributes: true,
          childList: true,
          characterData: true,
          subtree: true,
        });
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && observer !== undefined) {
          observer.disconnect();
          observer = undefined;
        }
      };
    },
    version: () => version,
    sync,
    watchParts() {
      if (trackParts || element === undefined) {
        return;
      }
      trackParts = true;
      // The snapshot starts now, so enabling the watch is not itself a change.
      parts = partEntries(element);
    },
  };
}

// ---------------------------------------------------------------------------
// Description -> part props
// ---------------------------------------------------------------------------

/** Wraps a kit listener so React's synthetic event becomes the native one. */
function wrapListener(
  handler: (event: Event) => void,
  store: PartStore,
): (event: ReactLikeEvent) => void {
  return (event) => {
    try {
      handler(event.nativeEvent ?? event);
    } finally {
      // The kit may have patched the element synchronously from the handler (a
      // press moves the machine). Re-reading here means a host that reads state
      // in the same task sees it; the observer is the async backstop.
      store.sync();
    }
  };
}

function dataState(value: AttrValue | undefined): string | undefined {
  if (typeof value === "string") {
    return value;
  }
  if (value === true) {
    return "";
  }
  return undefined;
}

function flag(value: AttrValue | undefined): boolean {
  return value === "" || value === true || value === "true";
}

function tri(value: AttrValue | undefined): boolean | "mixed" {
  if (value === "mixed") {
    return "mixed";
  }
  if (value === "true" || value === "" || value === true) {
    return true;
  }
  return false;
}

/** The state snapshot for one description's attributes. */
function stateOf(attrs: Record<string, AttrValue> | undefined): PrimitiveState {
  const state = dataState(attrs?.["data-state"]);
  const out: Record<string, unknown> = {
    state,
    disabled: flag(attrs?.["disabled"]) || flag(attrs?.["aria-disabled"]),
    pending: flag(attrs?.["data-pending"]) || state === "pending",
    busy: flag(attrs?.["aria-busy"]),
    open: state === "open" || flag(attrs?.["aria-expanded"]),
    pressed: tri(attrs?.["aria-pressed"]),
    checked: tri(attrs?.["aria-checked"]),
    selected: flag(attrs?.["aria-selected"]) || flag(attrs?.["data-selected"]),
    expanded: flag(attrs?.["aria-expanded"]) || state === "open",
    value:
      attrs?.["aria-valuenow"] !== undefined
        ? String(attrs["aria-valuenow"])
        : attrs?.["value"] !== undefined
          ? String(attrs["value"])
          : undefined,
  };
  for (const [name, value] of Object.entries(attrs ?? {})) {
    if (!name.startsWith("data-")) {
      continue;
    }
    const key = name
      .slice("data-".length)
      .replace(/-([a-z])/gu, (_match, letter: string) => letter.toUpperCase());
    if (key in out) {
      continue;
    }
    out[key] = value === "" || value === true ? true : value === "false" ? false : value;
  }
  return out as PrimitiveState;
}

/** A native listener for a type React has no event prop for. */
type NativeListeners = Record<string, (event: Event) => void>;

/**
 * The props for one description, as React props.
 *
 * Attributes go through the same translation the server renderer uses (class ->
 * className, style text -> object, boolean attributes as booleans) because a
 * host element is React's element, not the kit's. Listeners React can carry
 * become event props; the rest are returned separately so the part's ref can
 * attach them natively.
 */
function partElementProps(
  tag: string,
  description: Description | undefined,
  store: PartStore,
  nativeOut?: NativeListeners,
): PartElementProps {
  const props: Record<string, unknown> = { ...reactAttributes(tag, description?.attrs) };
  for (const [type, handler] of Object.entries(description?.on ?? {})) {
    const name = REACT_EVENTS[type];
    if (name !== undefined) {
      props[name] = wrapListener(handler, store);
      continue;
    }
    if (nativeOut !== undefined) {
      nativeOut[type] = (event) => {
        try {
          handler(event);
        } finally {
          store.sync();
        }
      };
    }
  }
  return props as PartElementProps;
}

// ---------------------------------------------------------------------------
// The handle's private half
// ---------------------------------------------------------------------------

/** A part as usePart and createParts read it. */
interface PartView {
  readonly tag: string;
  readonly props: PartElementProps;
  readonly state: PrimitiveState;
  readonly description: Description | undefined;
}

interface PrimitiveInternals {
  readonly store: PartStore;
  /** The part's view, or undefined when the component has no part by that name. */
  part(name: string): PartView | undefined;
}

const INTERNAL = Symbol("ui-kit.primitive.internal");

type InternalHandle = PrimitiveHandle & { [INTERNAL]: PrimitiveInternals };

function internalsOf(handle: PrimitiveHandle): PrimitiveInternals {
  return (handle as InternalHandle)[INTERNAL];
}

/** The element with data-part="<name>", depth-first through the description. */
function findPart(description: Description, name: string): Description | undefined {
  for (const child of description.children ?? []) {
    if (typeof child !== "object" || child === null || !("tag" in child)) {
      continue;
    }
    if (child.attrs?.["data-part"] === name) {
      return child;
    }
    const nested = findPart(child, name);
    if (nested !== undefined) {
      return nested;
    }
  }
  return undefined;
}

/** The element with data-part="<name>", depth-first through the live DOM. */
function findPartElement(root: Element, name: string): Element | undefined {
  // Not a querySelector on the name: it is a component's own part name, and
  // building an attribute selector from it would need CSS escaping the server
  // does not have (jsdom has no CSS.escape). The list is short.
  for (const element of root.querySelectorAll("[data-part]")) {
    if (element.getAttribute("data-part") === name) {
      return element;
    }
  }
  return undefined;
}

/**
 * A part element's current description.
 *
 * The renderer stores each node's current description on the node it owns, so a
 * part is read exactly like the root: attributes, listeners and all. An element
 * the kit did not create (host content placed in a slot) has no description; its
 * attributes still become props, so the part keeps its ARIA and state and loses
 * only listeners that were never attached to it.
 */
function livePartDescription(element: Element): Description {
  const described = descriptionOf(element);
  if (described !== undefined) {
    return described;
  }
  const attrs: Record<string, AttrValue> = {};
  for (const attribute of [...element.attributes]) {
    attrs[attribute.name] = attribute.value === "" ? true : attribute.value;
  }
  return { tag: element.tagName.toLowerCase(), attrs };
}

function partViewOf(description: Description, store: PartStore): PartView {
  return {
    tag: description.tag,
    props: partElementProps(description.tag, description, store),
    state: stateOf(description.attrs),
    description,
  };
}

// ---------------------------------------------------------------------------
// usePrimitivePart: the hook the generated wrappers and usePrimitive share
// ---------------------------------------------------------------------------

/** @internal What usePrimitivePart returns. */
export interface PrimitivePart {
  readonly tag: string;
  readonly props: PartElementProps;
  readonly state: PrimitiveState;
  readonly store: PartStore;
  readonly description: Description | undefined;
}

/**
 * Reads a component instance's root as part props.
 *
 * Shared with createReactComponent's render path so a generated wrapper and a
 * nested usePrimitive produce the same props for the same component. On a host
 * with no instance (a server render, or hydration's first pass) the component's
 * described pass is used, and disposed immediately: it exists only to produce the
 * initial attributes and state.
 *
 * @internal
 */
export function usePrimitivePart<Schema_ extends Schema, Api>(
  factory: ComponentFactory<Schema_, Api>,
  instance: ComponentInstance<Schema_, Api> | undefined,
  props: PropsOf<Schema_>,
  hostChildren?: ReactNode,
): PrimitivePart {
  const element = instance?.element;
  const held = useRef<{ element: HTMLElement | undefined; store: PartStore } | null>(null);
  if (held.current === null || held.current.element !== element) {
    held.current = { element, store: createPartStore(element) };
  }
  const store = held.current.store;
  useSyncExternalStore(store.subscribe, store.version, store.version);

  let description = element === undefined ? undefined : descriptionOf(element);
  if (description === undefined) {
    const pass = factory.describe(props);
    try {
      description = pass.description;
    } finally {
      pass.dispose();
    }
  }
  const tag = description?.tag ?? "div";
  const native: NativeListeners = {};
  const partProps = partElementProps(tag, description, store, native);
  if (hostChildren !== undefined) {
    partProps.children = hostChildren;
  }

  // The ref is stable so React does not detach and reattach it on every render;
  // the native listeners are re-applied after every commit, and the closures
  // they hold read the latest commit's handlers.
  const host = useRef<HTMLElement | null>(null);
  const latestNative = useRef<NativeListeners>(native);
  latestNative.current = native;
  const ref = useCallback((node: HTMLElement | null) => {
    host.current = node;
  }, []);
  (partProps as { ref?: Ref<HTMLElement> }).ref = ref;

  useIsomorphicLayoutEffect(() => {
    const node = host.current;
    if (node === null) {
      return;
    }
    const listeners = latestNative.current;
    for (const [type, handler] of Object.entries(listeners)) {
      node.addEventListener(type, handler);
    }
    return () => {
      for (const [type, handler] of Object.entries(listeners)) {
        node.removeEventListener(type, handler);
      }
    };
  });

  return { tag, props: partProps, state: stateOf(description?.attrs), store, description };
}

// ---------------------------------------------------------------------------
// usePrimitive
// ---------------------------------------------------------------------------

/**
 * Creates one component instance and keeps it alive for the host's element.
 *
 * Props update in place, the instance disposes on unmount, and StrictMode's
 * double mount is handled by the adapter's own lifetime rules (see
 * use-component.ts). With no DOM the instance is undefined and the handle still
 * carries the described state, so a server render works unchanged.
 */
export function usePrimitive<Schema_ extends Schema, Api>(
  factory: ComponentFactory<Schema_, Api>,
  options: PropsOf<Schema_> = {},
): PrimitiveHandle<Schema_, Api> {
  const props = options;
  const instance = useComponent(factory, props);
  const part = usePrimitivePart(factory, instance, props);

  const internals: PrimitiveInternals = {
    store: part.store,
    part(name) {
      if (name === "root" || name === "Root") {
        return { tag: part.tag, props: part.props, state: part.state, description: part.description };
      }
      part.store.watchParts();
      // The live element first: it is the one the component patched, so it
      // carries the listeners the component attached and the attributes as they
      // are now, not as this render's description remembers them.
      const element = instance?.element;
      if (element !== undefined) {
        const live = findPartElement(element, name);
        if (live !== undefined) {
          return partViewOf(livePartDescription(live), part.store);
        }
      }
      // Then the description: a server render has no element at all, and a part
      // a component portals (an overlay's panel) is not under the root element.
      if (part.description === undefined) {
        return undefined;
      }
      const found = findPart(part.description, name);
      return found === undefined ? undefined : partViewOf(found, part.store);
    },
  };

  return {
    instance,
    props: part.props,
    state: part.state,
    api: instance?.api,
    [INTERNAL]: internals,
  } as unknown as PrimitiveHandle<Schema_, Api>;
}

// ---------------------------------------------------------------------------
// usePart
// ---------------------------------------------------------------------------

/**
 * A part's own content, as React nodes.
 *
 * The description the component produced for the part still holds what it
 * rendered inside it, and describe.tsx already turns a description into React
 * elements (the server render's path, so the two agree). A slot placeholder is
 * not content: it is the element the host's own children are portalled into, and
 * rendering an empty one here would add a node the component never meant to own.
 */
function partContent(description: Description | undefined): ReactNode {
  const children = (description?.children ?? []).filter(isOwnContent);
  if (children.length === 0) {
    return undefined;
  }
  return descriptionNodes(children);
}

function isOwnContent(child: Child): boolean {
  if (child === null || child === undefined || child === false) {
    return false;
  }
  if (typeof child !== "object") {
    return true;
  }
  const described = child as Description;
  const isSlot = described.attrs !== undefined && "data-slot" in described.attrs;
  // An empty slot is the host's, not the component's; a slot that carries
  // fallback content is the component's own and is rendered like any other.
  return !isSlot || (described.children !== undefined && described.children.length > 0);
}

/**
 * The default view of one part: the component's own tag, the kit's attributes,
 * the host's props merged on top. render replaces the element entirely; children
 * may be content or a function of the state. Either way the element the host ends
 * up with carries the kit's ARIA and listeners, so behaviour and the
 * accessibility tree do not depend on the tag choice.
 *
 * Content has a precedence, and it is the same one the wrapper's children have:
 * the host's children win, then the content the component rendered for that part,
 * then nothing. A host that wants an empty part passes children: null (or an
 * empty fragment): that is content it chose, and it is not overridden.
 */
export function usePart<Api = unknown>(
  name: string,
  handle: PrimitiveHandle<Schema, Api>,
  props?: PartHostProps<PrimitiveState> | undefined,
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined,
): ReactNode {
  const internals = internalsOf(handle);
  useSyncExternalStore(internals.store.subscribe, internals.store.version, internals.store.version);
  const view = internals.part(name);
  if (view === undefined) {
    const available = internals.part("root") === undefined ? "no parts" : "a root part";
    throw new Error(
      'usePart("' +
        name +
        '"): the component has ' +
        available +
        ', and no element with data-part="' +
        name +
        '". Use the "root" part, or add data-part to the element the component renders for that part.',
    );
  }
  const merged = (
    props === undefined
      ? { ...view.props }
      : mergeProps(view.props, props as Record<string, unknown>)
  ) as PartHostProps<PrimitiveState>;
  // Host children were merged on top already; the component's own content is the
  // fallback when the host supplied none. undefined means "host said nothing",
  // which is why null (an explicit "no content") is not overwritten.
  if (merged.children === undefined) {
    const content = partContent(view.description);
    if (content !== undefined) {
      merged.children = content;
    }
  }
  const override =
    render ?? (props?.render as RenderProp<PartElementProps, PrimitiveState> | undefined);
  return renderElement(view.tag, merged, override, view.state);
}

// ---------------------------------------------------------------------------
// renderElement
// ---------------------------------------------------------------------------

/**
 * Renders a part: the host's function when given, the element otherwise. A
 * function child depends on state, so it is called here rather than passed to
 * React, which would not know what to do with it.
 */
export function renderElement<State = PrimitiveState>(
  tag: string,
  partProps: PartHostProps<State>,
  render?: RenderProp<PartElementProps<State>, State> | undefined,
  state?: State,
): ReactNode {
  if (render !== undefined) {
    // The host's element receives the props to spread; a function child is the
    // default view's business, not the render function's.
    return render(partProps as PartElementProps<State>, state as State);
  }
  const props = partProps as Record<string, unknown>;
  const { children, render: _ignored, ...rest } = props;
  const content =
    typeof children === "function"
      ? (children as (value: State) => ReactNode)(state as State)
      : (children as ReactNode);
  return createElement(tag, rest, content);
}

// ---------------------------------------------------------------------------
// mergeProps / mergeRefs
// ---------------------------------------------------------------------------

const EVENT_PROP = /^on[A-Z]/u;

function isEventProp(name: string, value: unknown): boolean {
  return EVENT_PROP.test(name) && typeof value === "function";
}

function mergeStyle(
  previous: unknown,
  next: unknown,
): Record<string, unknown> | string | undefined {
  if (typeof previous === "string" || typeof next === "string") {
    return next as string | undefined;
  }
  if (previous === undefined || previous === null) {
    return next as Record<string, unknown> | undefined;
  }
  if (next === undefined || next === null) {
    return previous as Record<string, unknown>;
  }
  return { ...(previous as Record<string, unknown>), ...(next as Record<string, unknown>) };
}

/** The keys any member of a union declares. */
type KeysOfUnion<Union> = Union extends unknown ? keyof Union : never;

/**
 * What mergeProps returns: the sources' props joined with later-wins per key.
 * Not an intersection - a key both sides set would become never - so each key
 * takes the winning source's type, with an index signature for host extras.
 */
export type MergedProps<Sources extends readonly unknown[]> = Sources extends readonly [
  infer First,
  ...infer Rest,
]
  ? Rest extends readonly []
    ? WidenFunctions<NonNullable<First>>
    : Omit<NonNullable<First>, Extract<KeysOfUnion<Rest[number]>, string>> &
        MergedProps<Rest>
  : Record<string, unknown>;

/**
 * Merged handlers accept whatever the element passes: the merged value forwards
 * to both sources, so one side's precise signature would be a guess.
 */
type WidenFunctions<Props> = {
  [K in keyof Props]: Props[K] extends (...args: never[]) => unknown
    ? (...args: unknown[]) => unknown
    : Props[K];
};

/**
 * Merges prop objects the way a kit component wants them merged.
 *
 * Later wins, with four exceptions that make composition work instead of
 * silently dropping one side: className joins; style merges per property; ref
 * chains through mergeRefs; and an onX handler wraps, earlier (kit) first, later
 * (host) second, same arguments. undefined in a later source does not clobber an
 * earlier value, so a host that leaves a prop out gets the kit's default.
 */
export function mergeProps<const Sources extends readonly (object | null | undefined)[]>(
  ...sources: Sources
): MergedProps<Sources> {
  const merged: Record<string, unknown> = {};
  const refs: unknown[] = [];

  for (const source of sources) {
    if (source === null || source === undefined) {
      continue;
    }
    for (const [name, value] of Object.entries(source)) {
      if (value === undefined) {
        continue;
      }
      if (name === "ref") {
        refs.push(value);
        continue;
      }
      if ((name === "className" || name === "class") && typeof value === "string") {
        const previous = merged[name];
        merged[name] =
          typeof previous === "string" && previous !== "" ? previous + " " + value : value;
        continue;
      }
      if (name === "style") {
        merged[name] = mergeStyle(merged[name], value);
        continue;
      }
      const previous = merged[name];
      if (isEventProp(name, value) && isEventProp(name, previous)) {
        const first = previous as (...args: unknown[]) => unknown;
        const second = value as (...args: unknown[]) => unknown;
        merged[name] = (...args: unknown[]) => {
          first(...args);
          return second(...args);
        };
        continue;
      }
      merged[name] = value;
    }
  }

  if (refs.length > 0) {
    merged["ref"] = mergeRefs(...(refs as Ref<unknown>[]));
  }
  return merged as MergedProps<Sources>;
}

/**
 * One callback ref for several.
 *
 * Container refs, kit refs and host refs all want the same node; a merge keeps
 * them all fed instead of the last one winning. Both callback refs and
 * { current } boxes are accepted.
 */
export function mergeRefs<T>(
  ...refs: readonly (Ref<T> | null | undefined)[]
): (value: T | null) => void {
  return (value) => {
    for (const ref of refs) {
      if (ref === null || ref === undefined) {
        continue;
      }
      if (typeof ref === "function") {
        ref(value);
        continue;
      }
      (ref as { current: T | null }).current = value;
    }
  };
}

// ---------------------------------------------------------------------------
// Composition: createParts, extendHandle, presentIn, readIn
// ---------------------------------------------------------------------------

/**
 * What the createParts argument accepts: a renderer for any props.
 *
 * Not exported, and deliberately untyped in its props: the map is the place a
 * host declares its own parts, each with its own props, and a single constraint
 * that accepted all of them would have to name "any props". The renderers a host
 * annotates keep their types in the returned components (see Parts).
 */
type LoosePartRenderer = (props: any, context: PartContext) => ReactNode;

/**
 * Turns a name -> renderer map into component-like parts.
 *
 * The kit's part props are merged in first, the host's props after (mergeProps'
 * rules), and the renderer is called with the result plus { handle, state, api,
 * name }. A part takes its handle from its own prop or the nearest presentIn
 * provider. The merge happens here, not in the renderer: that is what keeps a
 * part built from a primitive behaving like a generated component.
 */
export function createParts<Renderers extends Record<string, LoosePartRenderer>>(
  renderers: Renderers,
): Parts<Renderers> {
  const parts: Record<string, (props: Record<string, unknown>) => ReactNode> = {};
  for (const [name, renderer] of Object.entries(renderers)) {
    const Part = (props: Record<string, unknown>): ReactNode => {
      const { handle: given, ...rest } = props;
      // The handle comes from the default provider (presentIn without a name) or
      // from the part's own prop; the part's name is not a context name.
      const presented = readIn(undefined, { optional: true, part: name });
      const handle = (given ?? presented) as PrimitiveHandle | null;
      if (handle === null || handle === undefined) {
        throw new Error(
          "<parts." +
            name +
            "> needs a primitive handle: pass one as handle or render it inside a presentIn(handle) provider.",
        );
      }
      const internals = internalsOf(handle);
      useSyncExternalStore(
        internals.store.subscribe,
        internals.store.version,
        internals.store.version,
      );
      const view = internals.part(name);
      const merged = mergeProps(view?.props ?? {}, rest);
      return (renderer as PartRenderer<Record<string, unknown>, PrimitiveHandle>)(merged, {
        handle,
        state: view?.state ?? handle.state,
        api: handle.api,
        name,
      });
    };
    Part.displayName = name;
    parts[name] = Part;
  }
  return parts as unknown as Parts<Renderers>;
}

/**
 * A handle with extra api, without forking the component.
 *
 * Composition helpers (a confirmation wrapper, a disabled-context guard, a
 * menu's open logic) need to expose one more method next to the kit's own. The
 * extra object is merged over the api: the kit's methods stay, and a key an
 * extension deliberately redefines wins.
 */
export function extendHandle<Handle extends PrimitiveHandle, Extra extends object>(
  handle: Handle,
  extra: Extra | ((handle: Handle) => Extra),
): Handle & { readonly api: Handle["api"] & Extra } {
  const additions = typeof extra === "function" ? extra(handle) : extra;
  return {
    ...handle,
    api: { ...(handle.api ?? {}), ...additions } as Handle["api"] & Extra,
    [INTERNAL]: internalsOf(handle),
  } as Handle & { readonly api: Handle["api"] & Extra };
}

/**
 * Contexts keyed by name, so two unrelated families do not read each other's
 * handle: a dialog's provider and a menu's provider are different contexts.
 */
const presented = new Map<string, ReturnType<typeof createContext<PrimitiveHandle | null>>>();

function contextFor(name: string) {
  let context = presented.get(name);
  if (context === undefined) {
    context = createContext<PrimitiveHandle | null>(null);
    context.displayName = "Primitive(" + name + ")";
    presented.set(name, context);
  }
  return context;
}

/**
 * Publishes a handle to the parts below.
 *
 * Returns the provider component (a hook cannot wrap its caller's children):
 *
 *   const Provider = presentIn(handle);
 *   return <Provider>{children}</Provider>;
 *
 * The handle is read through a ref so the provider's identity is stable and
 * children are not remounted when the handle changes (which is every render).
 */
export function presentIn<Handle extends PrimitiveHandle>(
  handle: Handle,
  name = "handle",
): ComponentType<{ children?: ReactNode }> {
  const Context = contextFor(name);
  const latest = useRef(handle);
  latest.current = handle;
  return useMemo(() => {
    function Provider(props: { children?: ReactNode }): ReactNode {
      return createElement(Context.Provider, { value: latest.current }, props.children);
    }
    Provider.displayName = "Primitive(" + name + ").Provider";
    return Provider;
  }, [Context, name]);
}

/**
 * Reads the handle a parent presented.
 *
 * Throws with the part's name when there is none: a part outside its family is a
 * wiring mistake, not a state to render around. Pass { optional: true } when the
 * handle may legitimately come from a prop instead.
 */
export function readIn<Handle extends PrimitiveHandle = PrimitiveHandle>(
  name?: string,
): Handle;
export function readIn<Handle extends PrimitiveHandle = PrimitiveHandle>(
  name: string | undefined,
  options: { readonly part?: string; readonly optional: true },
): Handle | null;
export function readIn<Handle extends PrimitiveHandle = PrimitiveHandle>(
  name = "handle",
  options: { readonly part?: string; readonly optional?: boolean } = {},
): Handle | null {
  const handle = useContext(contextFor(name));
  if (handle !== null) {
    return handle as Handle;
  }
  if (options.optional === true) {
    return null;
  }
  const part = options.part === undefined ? "This part" : "<" + options.part + ">";
  throw new Error(
    part + " must be rendered inside a component that called presentIn(handle), or be given a handle prop.",
  );
}
