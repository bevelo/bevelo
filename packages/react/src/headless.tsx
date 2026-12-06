// The React adapter for the headless primitive kernel.
//
// Nothing here creates the kit's DOM. The host renders every part; this module
// turns a primitive's part() result into React props, merges the host's props
// and offers the composition surface: usePrimitive, usePart and createParts.
//
// What a host gets from one part, and how:
//
// - **The primitive's attributes, translated for React.** Attributes go through
//   describe.tsx's reactAttributes, the same mapping the description renderer
//   and the render-prop layer use: class -> className, style text -> object,
//   the boolean attributes as booleans, SVG names in camelCase, and a live
//   `value` on an input/textarea/select.
//
// - **The primitive's listeners as React event props.** The whole 55-name set
//   is mapped (dblclick -> onDoubleClick, focusin -> onFocus, ...). A listener
//   React has no prop for — a component
//   binding a custom event, `beforetoggle`, a vendor event — is attached with
//   addEventListener on the part's ref and removed when the part unmounts or
//   the handler identity changes.
//
// - **Refs merged, not replaced.** The adapter needs a ref for those native
//   listeners, and the host may pass its own. mergeProps chains them, so both
//   see the node and neither one silently wins.
//
// - **render and function children.** `render(props, state)` replaces the
//   element; a function child receives the same part state. Both receive the
//   primitive's own part state (Switch's `state.state`, a rating star's index,
//   ...), not a copy the adapter invents.
//
// - **Portals.** A part marked `portal` is rendered with createPortal into
//   core's layerRoot(), so an overlay part is not clipped by the host's box.
//   The flag lives in this adapter's part options (and in a createParts tag
//   definition), because the kernel has no portal flag; a part that carries
//   `portal: true` is honoured too. A server render has no DOM and no portal:
//   the part is rendered where it sits, so the first hydration render matches
//   and the move happens once the client render runs.
//
// - **Controlled options.** Options are routed by factory.optionNames, and a
//   prop that was supplied once and then removed is resent as `undefined`
//   instead of disappearing. Core latches a controlled field, so a value that
//   goes away does not silently turn the field uncontrolled: the host's last
//   value stays until the host sends another.
//
// - **Index and scope.** A part name is a role; a collection renders it more
//   than once. `{ index }` picks one by position and `{ scope }` labels a
//   group; both reach the slot callbacks as PartAddress and are never written
//   on the element.
//
// - **SSR and lifetime.** The instance is created during render (the kernel is
//   DOM-free, so that is safe on a server), disposed on unmount, and survives
//   StrictMode's simulated unmount/remount. React's useId is offered to a
//   primitive that declares an `idSeed` option, so generated ids agree across
//   a server render and hydration.
//
// What this adapter does not do:
//
// - A component-owned content/fallback slot (core's SlotDefinition has no
//   children). The host places children on the part it renders; the
//   primitive's default markup is not rendered for it.
// - Automatic data-part/data-slot markers. A primitive that wants them writes
//   them in its attrs, as primitives/switch does for the thumb.
// - Disposing a discarded server render. A server render has no effects, so
//   the instance made for it is released when the render is collected; a
//   client render obeys the lifetime rules above.
//
// @stable — follows semver.
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useId,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import type { ReactNode, Ref } from "react";
import { createPortal } from "react-dom";
import { bindPart, layerRoot, unwatched } from "@bevelo/core";
import type {
  BoundPartHandle,
  PartAddress,
  PrimitiveFactory,
  PrimitiveInstance,
  PrimitiveOptions,
  PrimitivePart,
} from "@bevelo/core";
import { mergeProps, renderElement } from "./primitive";
export { mergeProps };
import type { PartElementProps, RenderProp } from "./primitive";
import { reactAttributes } from "./describe";
import { useIsClient, useIsomorphicLayoutEffect } from "./primitive";
import { usePortalTarget } from "./portal-context";
import { FieldContext } from "./field-context";

export interface HeadlessHandle<
  Options extends PrimitiveOptions,
  State,
  Api,
> {
  readonly instance: PrimitiveInstance<Options, State, Api>;
  readonly api: Api;
  /** The root part's state, or the raw state when it has no root. */
  readonly state: Record<string, unknown>;
  part(name: string, address?: number | PartAddress): PrimitivePart | undefined;
  /**
   * A stable, document-unique seed for ids the primitive generates. It is
   * React's useId cut down to id-safe characters, so it is the same string on
   * a server render and on the first hydration render.
   */
  readonly idSeed: string;
  /** Whether this render may own DOM (false on the server and while hydrating). */
  readonly isClient: boolean;
}

/** One instance plus the facts its lifetime rules need. */
interface Entry<Options extends PrimitiveOptions, State, Api> {
  readonly instance: PrimitiveInstance<Options, State, Api>;
  readonly handle: HeadlessHandle<Options, State, Api>;
  /** Set by the effect setup, cleared by its cleanup: a deferred dispose only
   * runs when nothing re-armed the entry in between. */
  mounted: boolean;
  /** True once dispose ran, so a later render rebuilds rather than patching a
   * dead instance. */
  disposed: boolean;
}

/** React's useId without the characters an HTML id may not carry. */
function useIdSeed(): string {
  return useId().replace(/[^a-zA-Z0-9_-]/gu, "");
}

function clearNative(node: Element | null, bound: Record<string, (event: Event) => void>): void {
  for (const t in bound) {
    node?.removeEventListener(t, bound[t]!);
    delete bound[t];
  }
}

function usePrimitiveCore<
  Options extends PrimitiveOptions,
  State,
  Api,
>(
  primitive: PrimitiveFactory<Options, State, Api>,
  options: Partial<Options> = {},
): HeadlessHandle<Options, State, Api> {
  const idSeed = useIdSeed();
  const isClient = useIsClient();
  const supplied = options as Record<string, unknown>;

  // Every option name this host has supplied at least once. A name in here
  // that is absent from the current props is sent as undefined, so removing a
  // prop reaches the primitive instead of leaving its old value behind.
  const seen = useRef<Set<string> | null>(null);
  if (seen.current === null) {
    seen.current = new Set();
  }
  for (const key in supplied) {
    if (supplied[key] !== undefined) {
      seen.current.add(key);
    }
  }
  const payload: Record<string, unknown> = { ...supplied };
  for (const key of seen.current) {
    if (!(key in payload)) {
      payload[key] = undefined;
    }
  }
  // A primitive that takes its id seed from the adapter declares it as an
  // option. The host's own value wins; the seed is only the fallback, and it
  // never reaches the DOM by itself.
  const seeded = primitive.optionNames.includes("idSeed") && payload["idSeed"] === undefined;
  if (seeded) {
    payload["idSeed"] = idSeed;
  }

  const holder = useRef<Entry<Options, State, Api> | null>(null);
  let entry = holder.current;
  if (entry === null || entry.disposed) {
    // The initial options are the current props, not `payload`: a prop that
    // was never passed must not override a default with undefined. An explicit
    // undefined is treated the same way here, because React reads `prop={undefined}`
    // as "not supplied"; on a later update it is still sent, so removing a
    // value reaches the primitive.
    const initial: Record<string, unknown> = {};
    for (const key in supplied) {
      const value = supplied[key];
      if (value !== undefined) {
        initial[key] = value;
      }
    }
    if (seeded) {
      initial["idSeed"] = idSeed;
    }
    const instance = unwatched(() => primitive(initial as Partial<Options>));
    const handle: HeadlessHandle<Options, State, Api> = {
      instance,
      api: instance.api,
      get state() {
        const root = instance.part("root");
        return (root?.state ?? instance.get()) as Record<string, unknown>;
      },
      part: (name, address) => instance.part(name, address),
      idSeed,
      isClient,
    };
    entry = {
      instance,
      handle,
      mounted: false,
      disposed: false,
    };
    holder.current = entry;
  } else {
    const mutable = entry.handle as { idSeed: string; isClient: boolean };
    mutable.idSeed = idSeed;
    mutable.isClient = isClient;
  }
  const instance = entry.instance;

  useIsomorphicLayoutEffect(() => {
    instance.update(payload as Partial<Options>);
  });
  useIsomorphicLayoutEffect(() => {
    entry.mounted = true;
    entry.instance.keep();
    return () => {
      entry.mounted = false;
      // Release browser-only hooks (`whenKept`) without destroying primitive
      // state so `<Activity mode="hidden">` and StrictMode preserve state across
      // hide/show and remount cycles.
      entry.instance.release();
    };
  }, []);

  return entry.handle;
}

/**
 * Creates a primitive instance for this component. Options update in place;
 * the instance notifies once, and React re-renders the parts from the new
 * state. There is no element and no DOM ownership.
 *
 * A prop that was given once and then removed is resent as `undefined` rather
 * than dropped, because the host's props are the source of truth on every
 * render: dropping it would keep a stale value. A prop that was never given is
 * not sent, so a primitive's `defaults` survive.
 *
 * The instance disposes on unmount. StrictMode's cleanup-then-setup on the same
 * render output re-arms the entry before the deferred dispose runs, so the
 * instance React is still holding is not killed.
 */
export function usePrimitive<
  Options extends PrimitiveOptions,
  State,
  Api,
>(
  primitive: PrimitiveFactory<Options, State, Api>,
  options: Partial<Options> = {},
): HeadlessHandle<Options, State, Api> {
  const handle = usePrimitiveCore(primitive, options);
  const { instance, idSeed, isClient } = handle;
  const version = useSyncExternalStore(instance.subscribe, instance.version, instance.version);
  // A component that provides its handle through a context relies on a new
  // identity to re-render the readers of `state`, so each version has its own.
  return useMemo(() => ({ ...handle }), [handle, version, idSeed, isClient]);
}

// ---------------------------------------------------------------------------
// Native event -> React prop, and the listeners React cannot carry
// ---------------------------------------------------------------------------

/**
 * The React event prop for a native event type.
 *
 * headless-primitive.test.tsx pins every entry.
 *
 * React's onFocus/onBlur are native focusin/focusout (they bubble), so focusin
 * maps to onFocus rather than onFocusIn, which React does not accept. A type
 * that is not here is attached natively through the part's ref.
 */
const REACT_EVENT_PROPS: Readonly<Record<string, string>> = {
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
  // part would lose the listener.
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

/** A native listener for a type React has no event prop for. */
type NativeListeners = Record<string, (event: Event) => void>;

const noop = (): void => {};

/**
 * The props for one part, as React props.
 *
 * Attributes go through reactAttributes, the same translation a rendered
 * description uses, so a host element is spelled like the component's markup.
 * Listeners React can carry become event props; the rest are collected into
 * nativeOut so the part's ref can attach them natively.
 *
 * A live `value` is the one place that translation is wrong for a part: it
 * turns `value` into `defaultValue`, which React writes once, on mount. A part
 * is a real React element the primitive keeps re-rendering, so the value has to
 * stay live, or a field would keep showing stale text.
 */
function reactPartProps(
  part: PrimitivePart,
  nativeOut?: NativeListeners,
): Record<string, unknown> {
  const props = reactAttributes(part.tag, part.attrs) as Record<string, unknown>;
  const value = part.attrs["value"];
  if (
    value !== undefined &&
    value !== null &&
    value !== false &&
    /^(input|textarea|select)$/u.test(part.tag) &&
    "defaultValue" in props
  ) {
    props["value"] = value === true ? "" : String(value);
    delete props["defaultValue"];
    // React wants a controlled field to carry a change handler. One that does
    // nothing is installed only when the component has neither onChange nor
    // onInput; its own listener is attached natively in that case and still
    // sees the DOM event first.
    if (props["onChange"] === undefined && props["onInput"] === undefined) {
      props["onChange"] = noop;
    }
  }
  for (const [type, handler] of Object.entries(part.on)) {
    const wrapped = (event: ReactLikeEvent) => {
      handler(event.nativeEvent ?? (event as unknown as Event));
    };
    const name = REACT_EVENT_PROPS[type];
    if (name !== undefined) {
      props[name] = wrapped;
      continue;
    }
    if (nativeOut !== undefined) {
      nativeOut[type] = (wrapped as unknown) as (event: Event) => void;
    }
  }
  return props;
}

/** Whether this part is rendered outside the host's tree. */
function isPortalPart(part: PrimitivePart): boolean {
  // The kernel declares no portal flag; a part that carries one is honoured.
  return (part as PrimitivePart & { readonly portal?: boolean }).portal === true;
}

// ---------------------------------------------------------------------------
// usePart
// ---------------------------------------------------------------------------

/**
 * Which part, and how, a caller means.
 *
 * A part name is a role, not an identity: a rating renders one star per star
 * and a listbox one option per row. `index` picks the repetition, `scope` is a
 * caller label the slot sees, and `tag`/`portal` describe where the part goes.
 * Neither `index` nor `scope` is written on the element; both reach the slot
 * callbacks in the kernel as PartAddress.
 */
export interface PartOptions {
  /** 0-based position among the parts with this name. */
  readonly index?: number;
  /** A caller-defined label the slot may use to group repetitions. */
  readonly scope?: string;
  /** The tag to render instead of the one the primitive chose. */
  readonly tag?: string;
  /** Render under core's layerRoot() instead of where the host places it. */
  readonly portal?: boolean;
  /**
   * The element this part portals into, overriding both the layer root and any
   * enclosing `PortalTargetProvider`. This is the only way to target the part a
   * wrapper returns itself, because a hook cannot see a provider the same
   * component renders.
   */
  readonly portalTarget?: HTMLElement | DocumentFragment | undefined;
}

function resolvePartOptions(
  tagOrOptions?: string | PartOptions,
  extra?: PartOptions,
): {
  tag?: string;
  portal?: boolean;
  portalTarget?: HTMLElement | DocumentFragment | undefined;
  address?: PartAddress;
} {
  const merged: PartOptions = typeof tagOrOptions === "string"
    ? { ...(extra ?? {}), tag: tagOrOptions }
    : { ...tagOrOptions, ...(extra ?? {}) };
  const address: { index?: number; scope?: string } = {};
  if (merged.index !== undefined) {
    address.index = merged.index;
  }
  if (merged.scope !== undefined) {
    address.scope = merged.scope;
  }
  return {
    ...(merged.tag === undefined ? {} : { tag: merged.tag }),
    ...(merged.portal === undefined ? {} : { portal: merged.portal }),
    ...(merged.portalTarget === undefined ? {} : { portalTarget: merged.portalTarget }),
    ...(address.index === undefined && address.scope === undefined ? {} : { address }),
  };
}

/**
 * Renders one part of a primitive. The host's props win per mergeProps' rules:
 * className joins, style merges, events chain, refs chain. `render` replaces
 * the element; a function child receives the part's state.
 *
 * The fifth argument is either a tag (`usePart(handle, "thumb", props,
 * render, "i")`) or a PartOptions object (`{ index: 2 }`), because a repeated
 * part has to name its position and a tag override is the common case.
 *
 * Every call subscribes to the instance, so a part rendered by a component
 * that is not the one calling usePrimitive still re-renders on state changes.
 */
export function usePart<State = Record<string, unknown>>(
  handle: HeadlessHandle<PrimitiveOptions, unknown, unknown>,
  name: string,
  props: Record<string, unknown> = {},
  render?: RenderProp<PartElementProps<State>, State>,
  tagOrOptions?: string | PartOptions,
  extraOptions?: PartOptions,
): ReactNode {
  const resolved = resolvePartOptions(tagOrOptions, extraOptions);
  const instance = handle.instance;
  const addressIndex = resolved.address?.index;
  const addressScope = resolved.address?.scope;
  const sub = useRef<[number, number, string, string]>([0, 0, "", ""]);
  sub.current[3] = name + "\0" + addressIndex + "\0" + addressScope;
  sub.current[1] = instance.version();
  const subscribePartStore = useCallback(
    (onStoreChange: () => void) => {
      const s = sub.current;
      const k = s[3];
      s[2] = k;
      if (s[1] !== instance.version()) s[0] += 1;
      const unsub = instance.subscribePart(
        name,
        () => {
          s[0] += 1;
          onStoreChange();
        },
        resolved.address,
      );
      return () => {
        if (s[2] === k) s[2] = "";
        unsub();
      };
    },
    [instance, name, addressIndex, addressScope],
  );
  const getPartTick = useCallback(() => {
    const s = sub.current;
    return s[2] === s[3] || s[1] === instance.version() ? s[0] : s[0] + 1;
  }, [instance]);
  const renderedTick = useSyncExternalStore(subscribePartStore, getPartTick, getPartTick);
  const isClient = useIsClient();
  const contextPortalTarget = usePortalTarget();
  const field = useContext(FieldContext);

  // The ref for listeners React cannot carry and Core `slot.bind` / `slot.live`.
  const native = useRef<NativeListeners>({});
  const nativeBound = useRef<Record<string, (event: Event) => void>>({});
  const target = useRef<Element | null>(null);
  const boundTarget = useRef<Element | null>(null);
  const bound = useRef<BoundPartHandle | null>(null);
  const internalRef = useCallback((node: Element | null) => {
    target.current = node;
  }, []);
  useIsomorphicLayoutEffect(() => {
    const node = target.current;
    if (node !== boundTarget.current) {
      clearNative(boundTarget.current, nativeBound.current);
      bound.current?.dispose();
      bound.current = null;
      boundTarget.current = node;
    }
    if (node === null) {
      return;
    }
    if (bound.current === null && typeof HTMLElement !== "undefined" && node instanceof HTMLElement) {
      bound.current = bindPart(instance, name, node, resolved.address, { attaches: "all" });
    } else if (sub.current[0] === renderedTick) {
      // A part that changed after this render read it (a controlled option
      // applied in an earlier layout effect) has a stale element and a render
      // already queued; its commit runs the sync against the element it drew.
      bound.current?.sync(resolved.address);
    }
    const listeners = native.current;
    const nb = nativeBound.current;
    for (const type in nb) {
      if (!(type in listeners)) {
        node.removeEventListener(type, nb[type]!);
        delete nb[type];
      }
    }
    for (const type in listeners) {
      if (!(type in nb)) {
        const dispatch = (event: Event): void => {
          native.current[type]?.(event);
        };
        node.addEventListener(type, dispatch);
        nb[type] = dispatch;
      }
    }
  });
  useIsomorphicLayoutEffect(() => {
    return () => {
      clearNative(boundTarget.current, nativeBound.current);
      bound.current?.dispose({ leaving: true });
      bound.current = null;
      boundTarget.current = null;
    };
  }, [instance, name]);

  const part = handle.part(name, resolved.address);
  if (part === undefined) {
    return null;
  }

  const nativeOut: NativeListeners = {};
  const base = reactPartProps(part, nativeOut);
  native.current = nativeOut;
  // Chain host listeners BEFORE kit listeners so host `preventDefault()` vetoes kit behavior.
  const hostForMerge: Record<string, unknown> = { ...props };
  // A class name or style given as a function of the part's state follows it.
  for (const key of ["className", "style"]) {
    const given = hostForMerge[key];
    if (typeof given === "function") {
      hostForMerge[key] = (given as (state: unknown) => unknown)(part.state);
    }
  }
  for (const [key, baseVal] of Object.entries(base)) {
    const hostVal = hostForMerge[key];
    if (
      /^on[A-Z]/u.test(key) &&
      typeof baseVal === "function" &&
      typeof hostVal === "function"
    ) {
      const kitHandler = baseVal as (event: Event) => unknown;
      const hostHandler = hostVal as (event: Event) => unknown;
      delete base[key];
      hostForMerge[key] = (event: Event) => {
        const prevented = (): boolean =>
          (event as { defaultPrevented?: boolean } | undefined)?.defaultPrevented === true;
        const wasPrevented = prevented();
        hostHandler(event);
        if (!wasPrevented && prevented()) {
          return;
        }
        return kitHandler(event);
      };
    }
  }
  // Merged before the host's props, so a host ref is chained rather than
  // overwritten (mergeProps sends both through mergeRefs).
  base["ref"] = internalRef;
  const merged = mergeProps(base, hostForMerge) as Record<string, unknown>;
  // A control inside a `Field` with no name of its own is named and described by it.
  if (field !== null && field.instance !== instance) {
    Object.assign(merged, field.api.linksFor(resolved.tag ?? part.tag, merged));
  }
  const content = renderElement(
    resolved.tag ?? part.tag,
    merged as PartElementProps<State> & { children?: ReactNode },
    render,
    part.state as State,
  );
  const portal = resolved.portal ?? isPortalPart(part);
  // A server render cannot move a node to the layer root, and the first
  // hydration render must match what the server sent, so the portal is a client
  // render's business. `isClient` is React's answer, not `typeof document`.
  if (!(portal && isClient)) {
    return content;
  }
  return createPortal(
    content,
    resolved.portalTarget ?? contextPortalTarget ?? layerRoot(),
  );
}

// ---------------------------------------------------------------------------
// createParts
// ---------------------------------------------------------------------------

type Pascal<Name extends string> = Name extends `${infer Head}-${infer Tail}`
  ? `${Capitalize<Head>}${Pascal<Tail>}`
  : Capitalize<Name>;

/** A part's tag, or its tag plus where it renders. */
export type HeadlessPartDefinition = string | {
  readonly tag?: string;
  readonly portal?: boolean;
};

export type HeadlessRootProps<Options extends PrimitiveOptions> = Partial<Options> & {
  children?: ReactNode | ((state: Record<string, unknown>) => ReactNode);
  render?: RenderProp<PartElementProps<Record<string, unknown>>, Record<string, unknown>>;
  /** Render the root as this tag instead of the primitive's. */
  tag?: string;
  /** Render the root under the layer root (an overlay's own root). */
  portal?: boolean;
  // Open on purpose: the part's tag is the host's choice, so the ref's element
  // type is not knowable here. Ref<unknown> would refuse every callback ref
  // that names its node.
  ref?: Ref<any>;
  [key: string]: unknown;
};

export type HeadlessPartProps = {
  children?: ReactNode | ((state: Record<string, unknown>) => ReactNode);
  render?: RenderProp<PartElementProps<Record<string, unknown>>, Record<string, unknown>>;
  handle?: HeadlessHandle<PrimitiveOptions, unknown, unknown>;
  /** Which repetition, when the primitive renders this name more than once. */
  index?: number;
  /** A caller label the slot receives alongside the repetition. */
  scope?: string;
  /** Render the part as this tag instead of the primitive's. */
  tag?: string;
  /** Render the part under the layer root. */
  portal?: boolean;
  // See HeadlessRootProps.ref: the tag is the host's choice.
  ref?: Ref<any>;
} & Record<string, unknown>;

/** Component-specific DOM binding for a composition root. */
export type HeadlessRootBinding<Options extends PrimitiveOptions, State, Api> = (
  handle: HeadlessHandle<Options, State, Api>,
) => unknown;

export interface HeadlessPartsOptions<Options extends PrimitiveOptions, State, Api> {
  /** Runs in Root and returns the binding's root ref, when it needs one. */
  readonly useRootBinding?: HeadlessRootBinding<Options, State, Api>;
}

const useNoopRootBinding = (): undefined => undefined;

export type HeadlessRootPropsOf<F> =
  F extends PrimitiveFactory<infer Options, any, any>
    ? HeadlessRootProps<Options>
    : HeadlessRootProps<PrimitiveOptions>;

export type HeadlessParts<
  Options extends PrimitiveOptions,
  Tags extends Record<string, HeadlessPartDefinition>,
  State = unknown,
  Api = unknown,
> = {
  Root: (props: HeadlessRootProps<Options>) => ReactNode;
  useHandle: () => HeadlessHandle<Options, State, Api>;
} & {
  [K in keyof Tags as K extends "root" ? never : Pascal<K & string>]: (
    props: HeadlessPartProps,
  ) => ReactNode;
};

function definitionTag(definition: HeadlessPartDefinition | undefined): string | undefined {
  return typeof definition === "string" ? definition : definition?.tag;
}

function definitionPortal(definition: HeadlessPartDefinition | undefined): boolean | undefined {
  return typeof definition === "string" ? undefined : definition?.portal;
}

/**
 * Parts composition: Root creates the instance, every other part reads
 * it from context. Every element is React's, with the primitive's attributes
 * and listeners on it.
 *
 * A tag is either a string or `{ tag?, portal? }`; a part prop of the same name
 * (`tag`, `portal`) wins over the definition, and `index`/`scope` select a
 * repetition. `Root` routes props by `primitive.optionNames`: anything else is
 * an element prop, so `aria-*`, `className`, `ref` and data attributes reach
 * the element rather than the primitive.
 */
export function createParts<
  Options extends PrimitiveOptions,
  State,
  Api,
  const Tags extends Record<string, HeadlessPartDefinition>,
>(
  primitive: PrimitiveFactory<Options, State, Api>,
  tags: Tags,
  partsOptions: HeadlessPartsOptions<Options, State, Api> = {},
): HeadlessParts<Options, Tags, State, Api> {
  const Context = createContext<HeadlessHandle<Options, State, Api> | null>(null);
  const optionNames = new Set(primitive.optionNames);
  const definitions = tags as Record<string, HeadlessPartDefinition | undefined>;

  const Root = (props: Record<string, unknown>): ReactNode => {
    const {
      children,
      render,
      tag,
      portal,
      index: _index,
      scope: _scope,
      ...rest
    } = props;
    const options: Record<string, unknown> = {};
    const elementProps: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(rest)) {
      if (optionNames.has(key)) {
        options[key] = value;
      } else {
        elementProps[key] = value;
      }
    }
    const handle = usePrimitiveCore(primitive, options as Partial<Options>);
    const useBinding = partsOptions.useRootBinding ?? useNoopRootBinding;
    const bindingRef = useBinding(handle);
    const definition = definitions["root"];
    const rootTag = typeof tag === "string" ? tag : definitionTag(definition);
    const rootPortal = typeof portal === "boolean" ? portal : definitionPortal(definition);
    const partOptions: PartOptions = {
      ...(rootTag === undefined ? {} : { tag: rootTag }),
      ...(rootPortal === undefined ? {} : { portal: rootPortal }),
    };
    const content = usePart(
      handle as unknown as HeadlessHandle<PrimitiveOptions, unknown, unknown>,
      "root",
      { ...mergeProps(bindingRef === undefined ? {} : { ref: bindingRef }, elementProps), children },
      render as
        | RenderProp<PartElementProps<Record<string, unknown>>, Record<string, unknown>>
        | undefined,
      partOptions,
    );
    return createElement(Context.Provider, { value: handle }, content);
  };
  Root.displayName = primitive.name;

  const parts: Record<string, (props: Record<string, unknown>) => ReactNode> = {
    Root,
  };
  for (const [name, definition] of Object.entries(definitions)) {
    if (name === "root") {
      continue;
    }
    const Part = (props: Record<string, unknown>): ReactNode => {
      const {
        handle: given,
        render,
        index,
        scope,
        tag,
        portal,
        children,
        ...rest
      } = props;
      const presented = useContext(Context);
      const handle = (given ?? presented) as
        | HeadlessHandle<PrimitiveOptions, unknown, unknown>
        | null;
      if (handle === null || handle === undefined) {
        throw new Error("<" + pascal(name) + "> must be rendered inside <Root>.");
      }
      const definitionTagName = definitionTag(definition);
      const definitionPortalFlag = definitionPortal(definition);
      const partOptions: PartOptions = {
        ...(definitionTagName === undefined ? {} : { tag: definitionTagName }),
        ...(definitionPortalFlag === undefined ? {} : { portal: definitionPortalFlag }),
        ...(typeof tag === "string" ? { tag } : {}),
        ...(typeof portal === "boolean" ? { portal } : {}),
        ...(typeof index === "number" ? { index } : {}),
        ...(typeof scope === "string" ? { scope } : {}),
      };
      return usePart(
        handle,
        name,
        { ...rest, children },
        render as
          | RenderProp<PartElementProps<Record<string, unknown>>, Record<string, unknown>>
          | undefined,
        partOptions,
      );
    };
    Part.displayName = pascal(name);
    parts[Part.displayName] = Part;
  }
  const useHandle = (): HeadlessHandle<Options, State, Api> => {
    const handle = useContext(Context);
    if (handle === null) {
      throw new Error("createParts parts must render inside their Root.");
    }
    useSyncExternalStore(handle.instance.subscribe, handle.instance.version, handle.instance.version);
    return handle;
  };
  return { ...parts, useHandle } as unknown as HeadlessParts<Options, Tags, State, Api>;
}

function pascal(name: string): string {
  return name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}
