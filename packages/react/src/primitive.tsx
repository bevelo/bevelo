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
// What a part follows, and when - the three things a host is most likely to be
// surprised by:
//
// 1. A part is current in the same commit the host renders, not the one after.
//    The instance still patches its own DOM in a layout effect, after the render
//    that read it, so the hook subscribes to that patch and re-renders once
//    before paint: when the commit ends, the host's element carries the current
//    description. That costs one extra render per prop change and it is what
//    lets a test assert straight after a synchronous rerender. The order is
//    fixed by hook order - useComponent's update+flush effect runs first, then
//    the store's settle effect - and the MutationObserver stays as the backstop
//    for what the instance changes outside a React commit (a timer, a gesture).
//    A portalled part is watched the same way, which is why the store also
//    observes the layer container such a part was resolved from.
//
// 2. A name a component renders more than once takes options. { index } picks one
//    in document order (the second option, the third star), { scope } restricts
//    the search to the inside of one of the component's own elements (the row of
//    a specific item). Neither changes the default: the first match in document
//    order, which is what every usePart call meant before the options existed.
//
// 3. A portalled part (an overlay's panel) is resolved from its live node under
//    the document's layer root, not from the description, so a patch to it -
//    opening, closing, a new label - is visible to the host in the same commit.
//    What identifies a layer: the element marked data-ui-kit-layer-root (one per
//    document, created lazily as the last child of body) that the platform
//    appends portalled nodes to, plus the elements the platform's layer stack
//    holds; the platform's layerRoot() and layers() are the source of truth for
//    both, and this module only reads them. A part is matched to its node by the
//    description identity the renderer stores on the node, so two instances of
//    the same overlay cannot read each other's panel.
//
// What this layer does not do, so a host picks it for the right component:
//
// - The instance's element is not inserted, so its inner DOM is not on screen.
//   A part's element is not moved either: the host renders an element of its own
//   and the kit's attributes and listeners land on it. That is what a part the
//   host wants to own needs, but the host also owns the composition: it places
//   the parts in order, because this module never renders the component's tree
//   around them. (A component whose root is portalled still has its own root
//   placed in the layer root by the renderer; a host that owns that root should
//   expect the kit's element to be there.)
// - A part's content is the component's own content for that element only; the
//   rest of the component's markup is not reproduced. Host React content still
//   reaches the component through its slot, not through here.
// - A part is read from the description the renderer stored on its node, not
//   from a fresh scan of that node's attributes: a DOM fact a component writes
//   outside its description (a positioning engine's transform) is on the live
//   node but not in the part's props. The root part works the same way.
// - A listener React has no event prop for is attached through the root's ref
//   only; a part has no ref of its own, so such a listener is dropped for a
//   non-root part.
//
// @stable — follows semver.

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
  Slots,
} from "@ui-kit/core";
import { layers } from "@ui-kit/core";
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
  /**
   * The tag the component renders for this part.
   *
   * A part's element is the component's choice, not the host's: a progress track
   * is a div and a slider thumb is a span. A renderer that hard-coded the tag
   * would be a second declaration of the same fact, and the two would drift the
   * first time a component changed its markup.
   */
  readonly tag: string;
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
  // error is a media event, not a bubbling DOM one: React still exposes it as
  // onError (an avatar's image and a broken src), and without the mapping a
  // part that does not own the root would lose the listener.
  error: "onError",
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
   * The same-commit sync point: called by a layout effect after the instance has
   * patched its DOM, it re-renders a subscriber before paint when the patch
   * changed anything on screen.
   *
   * It has to be the *DOM* that answers "did anything change", not the
   * description object: the instance replaces its description on every flush
   * (even a flush whose props did not move), so identity alone would re-render
   * on every commit and never settle. The MutationObserver already sees the real
   * mutations, and its records can be drained synchronously here, which is the
   * one signal that distinguishes "this commit changed the DOM" from "this
   * commit restated it".
   */
  settle(): void;
  /**
   * Starts comparing the marked part elements as well as the root.
   *
   * Called the first time a host asks for a part other than the root: scanning
   * the subtree costs a walk, and a host that never names a part (the wrapper's
   * render path, a flat control) should not pay for one on every patch.
   */
  watchParts(): void;
  /**
   * Watches a container a resolved part lives in, so a patch to that part is a
   * change this store can see.
   *
   * A portalled part is not in the instance's subtree, so the subtree observer
   * cannot report its patches; the layer root it lives under can. Only called
   * when a part had to be resolved outside the instance, so a host with local
   * parts never pays for a document-wide observer.
   */
  watchNode(node: Element): void;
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
  // Where a part can be patched: the instance's element, and any layer container
  // a portalled part was resolved from. Kept across a disconnect so the next
  // subscriber observes the same nodes again.
  const watchTargets = new Set<Element>();
  const observedTargets = new Set<Element>();

  const OBSERVED: MutationObserverInit = {
    attributes: true,
    childList: true,
    characterData: true,
    subtree: true,
  };

  const observeTargets = (): void => {
    if (observer === undefined) {
      return;
    }
    if (element !== undefined) {
      watchTargets.add(element);
    }
    for (const target of watchTargets) {
      if (observedTargets.has(target)) {
        continue;
      }
      observedTargets.add(target);
      observer.observe(target, OBSERVED);
    }
  };

  const notify = (): void => {
    version += 1;
    for (const listener of listeners) {
      listener();
    }
  };

  /** Takes the current descriptions as read, and says whether they moved. */
  const refresh = (): boolean => {
    if (element === undefined) {
      return false;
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
    return changed;
  };

  const sync = (): void => {
    if (refresh()) {
      notify();
    }
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      if (observer === undefined) {
        observer = new MutationObserver(sync);
        observedTargets.clear();
        observeTargets();
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && observer !== undefined) {
          observer.disconnect();
          observer = undefined;
          observedTargets.clear();
        }
      };
    },
    version: () => version,
    sync,
    settle() {
      if (element === undefined) {
        return;
      }
      // No observer means no subscriber (it is created by subscribe and dropped
      // with the last listener), so there is nothing to tell before paint; the
      // snapshots are still taken so a later sync does not report a phantom
      // change.
      if (observer === undefined || observer.takeRecords().length === 0) {
        refresh();
        return;
      }
      // The instance's flush mutated its DOM in this commit. That is a change
      // the host's element was not built from yet, and it is being asked for
      // before the browser paints.
      sync();
    },
    watchParts() {
      if (trackParts || element === undefined) {
        return;
      }
      trackParts = true;
      // The snapshot starts now, so enabling the watch is not itself a change.
      parts = partEntries(element);
    },
    watchNode(node) {
      if (watchTargets.has(node)) {
        return;
      }
      watchTargets.add(node);
      observeTargets();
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
  /** The instance's content slots; see PrimitivePart.slots. */
  readonly slots: Slots | undefined;
  /** The part's view, or undefined when the component has no part by that name. */
  part(name: string, options?: PartOptions | undefined): PartView | undefined;
}

const INTERNAL = Symbol("ui-kit.primitive.internal");

type InternalHandle = PrimitiveHandle & { [INTERNAL]: PrimitiveInternals };

function internalsOf(handle: PrimitiveHandle): PrimitiveInternals {
  return (handle as InternalHandle)[INTERNAL];
}

// ---------------------------------------------------------------------------
// Choosing which part: document order, options, and the layer root
// ---------------------------------------------------------------------------

/**
 * Which match to take when a component renders one part name more than once.
 *
 * A part name is a role, not an identity: a rating renders five stars, a
 * timeline one title per item, a listbox one option per row. Before this every
 * one of those resolved to the first match in document order, which meant a host
 * could only own the first star. The options are how a host says which one it
 * meant, and both are optional: with neither, the answer is unchanged.
 *
 * They apply to a named part. The "root" part has one element by definition and
 * ignores them.
 */
export interface PartOptions {
  /**
   * Which match to take, 0-based, in document order.
   *
   * { index: 2 } is the third element carrying the part's data-part marker, so
   * on a rating { index: 2 } is its third star. An index past the last match is
   * a wiring mistake and throws with the count, rather than rendering part of
   * the component with the wrong element.
   */
  readonly index?: number;
  /**
   * A CSS selector the part must be inside of.
   *
   * It is matched against the elements the component itself rendered - the chain
   * between the part and the instance's own element - not against the host's
   * document, so a host can scope by a row the component drew. On a live host
   * this is ordinary CSS, evaluated by the browser (Element.matches). When there
   * is no live DOM (a server render, or a portalled part with no node yet) only a
   * single compound selector is meaningful, because a description is plain
   * attributes: a tag, .class, #id, [attr] and [attr=value]; a combinator or a
   * pseudo-class throws instead of silently matching nothing.
   *
   * With both options the scope narrows the list and the index picks from what
   * is left.
   */
  readonly scope?: string;
}

/** One element carrying data-part="<name>", the instance's own element first. */
function partElements(root: Element, name: string): Element[] {
  const elements: Element[] = [];
  // The root can carry a part marker too (a command palette's portalled panel is
  // its own root and is marked "panel"), and it is the first element in document
  // order, so it is read before its descendants.
  if (root.getAttribute("data-part") === name) {
    elements.push(root);
  }
  // Not a querySelector on the name: it is a component's own part name, and
  // building an attribute selector from it would need CSS escaping the server
  // does not have (jsdom has no CSS.escape). The list is short.
  for (const element of root.querySelectorAll("[data-part]")) {
    if (element.getAttribute("data-part") === name) {
      elements.push(element);
    }
  }
  return elements;
}

/**
 * Whether the part has an ancestor matching scope.
 *
 * The walk is the DOM's own ancestry, so it includes the instance's element
 * (whose parent is null in the primitive path: the kit's DOM is never inserted)
 * and, for a portalled part, the elements between it and the layer root. The
 * part itself is not a scope anchor: "inside" means an ancestor.
 */
function insideScope(element: Element, scope: string): boolean {
  for (let current = element.parentElement; current !== null; current = current.parentElement) {
    if (matchesScope(current, scope)) {
      return true;
    }
  }
  return false;
}

/** Element.matches, with a typo in the selector reported as the host's mistake. */
function matchesScope(element: Element, scope: string): boolean {
  try {
    return element.matches(scope);
  } catch {
    throw new Error(
      'usePart scope "' + scope + '" is not a valid CSS selector for this element.',
    );
  }
}

/** One description carrying data-part="<name>", with its ancestor descriptions. */
interface DescribedPart {
  readonly description: Description;
  readonly ancestors: readonly Description[];
}

/**
 * Every description carrying data-part="<name>", in document order.
 *
 * This is the description tree's equivalent of partElements: the root is
 * included when it is marked (a portalled panel can be the root), and the walk
 * keeps the ancestor chain so a scope selector can be evaluated without a DOM.
 * The chain is only materialised for matches; a walk over a big component pays
 * one array push per node.
 */
function describedParts(root: Description, name: string): DescribedPart[] {
  const found: DescribedPart[] = [];
  const path: Description[] = [];
  const visit = (description: Description): void => {
    if (description.attrs?.["data-part"] === name) {
      found.push({ description, ancestors: [...path] });
    }
    path.push(description);
    for (const child of description.children ?? []) {
      if (typeof child === "object" && child !== null && "tag" in child) {
        visit(child);
      }
    }
    path.pop();
  };
  visit(root);
  return found;
}

/** A description test compiled from a scope selector, for the no-DOM path. */
type ScopeTest = (description: Description) => boolean;

const SCOPE_COMPOUND = /^(?:[a-zA-Z][a-zA-Z0-9-]*)?(?:[.#][A-Za-z0-9_-]+|\[[^\]]*\])*$/u;

function scopeNeedsDomError(scope: string): Error {
  return new Error(
    'usePart scope "' +
    scope +
    '" needs a live DOM: a description is plain attributes, so only a single compound selector can be matched there (a tag, .class, #id, [attr] or [attr="value"]). A combinator or pseudo-class is only meaningful against a browser. ' +
    "Render with a DOM, or use a selector a description can answer.",
  );
}

function attributeText(value: AttrValue | undefined): string | undefined {
  if (value === undefined || value === null || value === false) {
    return undefined;
  }
  return value === true ? "" : String(value);
}

/**
 * Compiles a scope selector into a test over descriptions.
 *
 * Only the subset a description can answer: one compound of a tag, classes, an
 * id and attribute presence/equality tests. Anything a browser needs layout or
 * a tree walk for (a combinator, a pseudo-class) is refused with a message that
 * says so, because silently matching nothing would be worse than an error.
 */
function compileScope(scope: string): ScopeTest {
  const text = scope.trim();
  if (text === "" || !SCOPE_COMPOUND.test(text)) {
    throw scopeNeedsDomError(scope);
  }
  let tag: string | undefined;
  const classes: string[] = [];
  let id: string | undefined;
  const attributes: { name: string; value?: string }[] = [];
  let rest = text;
  const tagMatch = /^[a-zA-Z][a-zA-Z0-9-]*/u.exec(rest);
  if (tagMatch !== null) {
    tag = tagMatch[0].toLowerCase();
    rest = rest.slice(tagMatch[0].length);
  }
  while (rest !== "") {
    const marker = rest[0];
    if (marker === "." || marker === "#") {
      const match = /^[.#]([A-Za-z0-9_-]+)/u.exec(rest);
      if (match === null || match[1] === undefined) {
        throw scopeNeedsDomError(scope);
      }
      if (marker === ".") {
        classes.push(match[1]);
      } else {
        id = match[1];
      }
      rest = rest.slice(match[0].length);
      continue;
    }
    const end = rest.indexOf("]");
    if (marker !== "[" || end === -1) {
      throw scopeNeedsDomError(scope);
    }
    const body = rest.slice(1, end);
    const equals = body.indexOf("=");
    if (equals === -1) {
      attributes.push({ name: body.trim() });
    } else {
      const name = body.slice(0, equals).trim();
      let value = body.slice(equals + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      attributes.push({ name, value });
    }
    rest = rest.slice(end + 1);
  }
  return (description) => {
    if (tag !== undefined && description.tag.toLowerCase() !== tag) {
      return false;
    }
    const attrs = description.attrs;
    if (id !== undefined && attributeText(attrs?.["id"]) !== id) {
      return false;
    }
    if (classes.length > 0) {
      const names = (attributeText(attrs?.["class"]) ?? "").split(/\s+/u);
      for (const name of classes) {
        if (!names.includes(name)) {
          return false;
        }
      }
    }
    for (const attribute of attributes) {
      const value = attributeText(attrs?.[attribute.name]);
      if (value === undefined) {
        return false;
      }
      if (attribute.value !== undefined && value !== attribute.value) {
        return false;
      }
    }
    return true;
  };
}

/** The attribute that marks the element the platform appends portalled nodes to. */
const LAYER_ROOT_ATTRIBUTE = "data-ui-kit-layer-root";

/**
 * The containers a portalled part can live in.
 *
 * Two sources, because a layer can be pointed somewhere else: the document's
 * layer root (the styled [data-ui-kit-layer-root] element the platform creates
 * as the last child of body) and the elements the platform's layer stack holds
 * (pushLayer's panels, which also carry the stack order). Neither is created
 * here: reading a part must not append a layer root to a document that has none.
 */
function layerContainers(doc: Document): Element[] {
  const containers: Element[] = [];
  const root = doc.querySelector("[" + LAYER_ROOT_ATTRIBUTE + "]");
  if (root !== null) {
    containers.push(root);
  }
  for (const element of layers()) {
    if (element.ownerDocument === doc && !containers.includes(element)) {
      containers.push(element);
    }
  }
  return containers;
}

/**
 * The live node of every portalled part in this document, keyed by description.
 *
 * Identity is what makes this safe: the renderer stores each node's current
 * description on the node it owns, and the description a component renders for
 * its portalled part is the very object stored there, so two instances of the
 * same overlay open at once cannot read each other's panel. A node whose
 * description is not ours is skipped.
 */
function liveLayerIndex(containers: readonly Element[]): Map<Description, Element> {
  const index = new Map<Description, Element>();
  const record = (element: Element): void => {
    const description = descriptionOf(element);
    if (description !== undefined && !index.has(description)) {
      index.set(description, element);
    }
  };
  for (const container of containers) {
    if (container.hasAttribute("data-part")) {
      record(container);
    }
    for (const element of container.querySelectorAll("[data-part]")) {
      record(element);
    }
  }
  return index;
}

/** One candidate for a named part: a live node, a description, or both. */
interface PartCandidate {
  readonly element: Element | undefined;
  readonly description: Description;
  /** Ancestor descriptions, only filled for a description the DOM cannot show. */
  readonly ancestors: readonly Description[];
}

function partIndexError(name: string, count: number, index: number): Error {
  return new Error(
    'usePart("' +
    name +
    '", { index: ' +
    index +
    " }): the component renders " +
    count +
    (count === 1 ? " element" : " elements") +
    ' with data-part="' +
    name +
    '", and indices are 0-based, so ' +
    index +
    " is out of range. Pass an index from 0 to " +
    (count - 1) +
    ", or leave the option out for document order.",
  );
}

function partScopeError(name: string, scope: string, count: number): Error {
  return new Error(
    'usePart("' +
    name +
    '", { scope: "' +
    scope +
    '" }): the component renders ' +
    count +
    (count === 1 ? " element" : " elements") +
    ' with data-part="' +
    name +
    '", but none of them is inside an element matching "' +
    scope +
    "\". The selector is matched against the elements the component rendered, not against the host's document.",
  );
}

/**
 * Resolves one named part of an instance: the live node when there is one, the
 * description when there is not.
 *
 * The candidate list is document order with the instance's own DOM first, then
 * the portalled parts the component rendered (those under the layer root, in the
 * order the component rendered them). Scope narrows the list, index picks from
 * it, and a selector or index that matches nothing throws: a host that asked for
 * the third option of a two-option list asked for something that does not exist,
 * and rendering the first one instead would hide the mistake.
 */
function resolvePart(
  name: string,
  element: Element | undefined,
  rootDescription: Description | undefined,
  store: PartStore,
  options: PartOptions | undefined,
): PartView | undefined {
  const local = element === undefined ? [] : partElements(element, name);
  const described = rootDescription === undefined ? [] : describedParts(rootDescription, name);
  const candidates: PartCandidate[] = [];
  const liveDescriptions = new Set<Description | undefined>();
  for (const partElement of local) {
    const description = descriptionOf(partElement);
    liveDescriptions.add(description);
    candidates.push({
      element: partElement,
      description: description ?? livePartDescription(partElement),
      ancestors: [],
    });
  }
  // A description that already resolved to one of the instance's own elements
  // must not be offered twice; what is left is a portalled part (not in the
  // instance's subtree) or a part with no node at all (a server render).
  const portalled = described.filter((entry) => !liveDescriptions.has(entry.description));
  if (portalled.length > 0) {
    let index: Map<Description, Element> = new Map();
    if (element !== undefined) {
      const containers = layerContainers(element.ownerDocument);
      // The store has to see a patch to these: the layer root is outside the
      // instance's subtree, so without it a portalled part's prop change would
      // wait for the next unrelated render.
      for (const container of containers) {
        store.watchNode(container);
      }
      index = liveLayerIndex(containers);
    }
    for (const entry of portalled) {
      candidates.push({
        element: index.get(entry.description),
        description: entry.description,
        ancestors: entry.ancestors,
      });
    }
  }
  if (candidates.length === 0) {
    return undefined;
  }

  const scope = options?.scope;
  let scopeTest: ScopeTest | undefined;
  const scoped =
    scope === undefined
      ? candidates
      : candidates.filter((candidate) => {
        if (candidate.element !== undefined) {
          return insideScope(candidate.element, scope);
        }
        // No live node: the description tree still holds the ancestors, and
        // they can answer the compound-selector subset a description supports.
        scopeTest ??= compileScope(scope);
        return candidate.ancestors.some((ancestor) => scopeTest?.(ancestor) === true);
      });
  if (scope !== undefined && scoped.length === 0) {
    throw partScopeError(name, scope, candidates.length);
  }
  const wanted = options?.index ?? 0;
  const chosen = scoped[wanted];
  if (chosen === undefined) {
    throw partIndexError(name, scoped.length, wanted);
  }
  return partViewOf(
    chosen.element === undefined ? chosen.description : livePartDescription(chosen.element),
    store,
  );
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
  /**
   * The instance's content slots, or undefined when it offers none.
   *
   * usePart needs it to tell a slot placeholder from the components' data-slot
   * compatibility alias of the same name; see isSlotPlaceholder.
   */
  readonly slots: Slots | undefined;
  /**
   * The content the component rendered into its root, as React nodes — what a
   * direct wrapper renders when the host supplied no children.
   *
   * A slot placeholder is not content (it is where the host's nodes are
   * portalled), so this is undefined for a root whose only child is one.
   */
  readonly content: ReactNode;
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
  let slots = instance?.slots;
  if (description === undefined) {
    // No live description: a server render, or hydration's first pass. The
    // described pass produces the same description the wrapper serialises, and
    // its slots map (empty until refs run, which they never do here) is what
    // tells a slot placeholder from a component's data-slot alias.
    const pass = factory.describe(props);
    try {
      description = pass.description;
      slots = pass.slots;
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

  // The same-commit sync point. This effect is declared after useComponent's
  // update+flush effect, so by the time it runs the instance has already patched
  // the description this render read (React runs a component's layout effects in
  // declaration order). settle() then re-renders before paint when that patch
  // changed the DOM, which is what makes the host's element current in the commit
  // that carried the prop change, not the one after it. On a commit that only
  // restated the same DOM it does nothing, so it cannot loop.
  useIsomorphicLayoutEffect(() => {
    store.settle();
  });

  return {
    tag,
    props: partProps,
    state: stateOf(description?.attrs),
    store,
    description,
    slots,
    content: hostChildren === undefined ? partContent(description, slots) : undefined,
  };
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
    slots: part.slots,
    part(name, options) {
      if (name === "root" || name === "Root") {
        return { tag: part.tag, props: part.props, state: part.state, description: part.description };
      }
      part.store.watchParts();
      // The live element first, then the layer root (a portalled panel), then
      // the description (a server render has no element at all). resolvePart
      // owns that order and the index/scope choice, and throws for an index or a
      // scope that matches nothing.
      return resolvePart(name, instance?.element, part.description, part.store, options);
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
/**
 * A part's own content, as React nodes.
 *
 * The description the component produced for the part still holds what it
 * rendered inside it, and describe.tsx already turns a description into React
 * elements (the server render's path, so the two agree). A slot placeholder is
 * not content: it is the element the host's own children are portalled into, and
 * rendering an empty one here would add a node the component never meant to own.
 */
function partContent(description: Description | undefined, slots: Slots | undefined): ReactNode {
  const children = (description?.children ?? []).filter((child) => isOwnContent(child, slots));
  if (children.length === 0) {
    return undefined;
  }
  return descriptionNodes(children);
}

/**
 * Whether a description child is the component's own content rather than a slot
 * placeholder for the host's.
 *
 * A slot is the element core marks with data-slot and records in the instance's
 * slots map (component.ts's contentSlot); the adapter ports the host's nodes into
 * it. The marker alone cannot answer this any more: components also emit
 * data-slot as the compatibility alias for the reference stylesheets' slot names
 * (switch-thumb, field-description, ...), so a real part element carries the same
 * marker. The instance's slots map is the authoritative answer on a client
 * render. With no keys to consult - a server render, where the ref callbacks that
 * fill the map never ran - the marker's shape is the fallback: a placeholder
 * carries nothing but data-slot.
 */
function isOwnContent(child: Child, slots: Slots | undefined): boolean {
  if (child === null || child === undefined || child === false) {
    return false;
  }
  if (typeof child !== "object") {
    return true;
  }
  const described = child as Description;
  if (!isSlotPlaceholder(described, slots)) {
    return true;
  }
  // An empty slot is the host's, not the component's; a slot that carries
  // fallback content is the component's own and is rendered like any other.
  return described.children !== undefined && described.children.length > 0;
}

/** Whether this description is the element a host's content is portalled into. */
function isSlotPlaceholder(description: Description, slots: Slots | undefined): boolean {
  const attrs = description.attrs;
  if (attrs === undefined || !("data-slot" in attrs)) {
    return false;
  }
  const name = attrs["data-slot"];
  if (typeof name !== "string") {
    return false;
  }
  // No map at all means the component offers no slots: every data-slot marker in
  // its tree is the compatibility alias, so all of it is the component's content.
  if (slots === undefined) {
    return false;
  }
  if (name in slots) {
    return true;
  }
  return Object.keys(slots).length === 0 && Object.keys(attrs).length === 1;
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
 *
 * options picks which match when the component rendered that name more than once
 * ({ index } in document order, { scope } inside one of the component's own
 * elements), and it is how a portalled part is named at all: a part the component
 * portals lives under the layer root, and it is read from its live node there.
 * The view is current in the same commit the host renders: a prop change re-renders
 * through the store's settle effect before paint, so a host may assert the
 * element's attributes straight after a synchronous rerender.
 */
export function usePart<Api = unknown>(
  name: string,
  handle: PrimitiveHandle<Schema, Api>,
  props?: PartHostProps<PrimitiveState> | undefined,
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined,
  options?: PartOptions | undefined,
): ReactNode {
  const internals = internalsOf(handle);
  useSyncExternalStore(internals.store.subscribe, internals.store.version, internals.store.version);
  const view = internals.part(name, options);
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
    const content = partContent(view.description, internals.slots);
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
      // A part the component renders more than once — a rating's five stars, a
      // carousel's slides — is chosen by `index`, the same option `usePart`
      // takes. Without it every one of them would render the first match, which
      // is a silent wrong answer rather than an error: five stars that all press
      // the first one look right until a user touches them.
      const index = rest["index"];
      const options = typeof index === "number" ? { index } : undefined;
      const view = internals.part(name, options);
      const merged = mergeProps(view?.props ?? {}, rest);
      // `index` selected the part; writing it onto the element would put a
      // private prop in the DOM.
      delete (merged as Record<string, unknown>)["index"];
      return (renderer as PartRenderer<Record<string, unknown>, PrimitiveHandle>)(merged, {
        handle,
        state: view?.state ?? handle.state,
        api: handle.api,
        name,
        tag: view?.tag ?? "div",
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
