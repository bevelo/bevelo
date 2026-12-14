// The Solid adapter for the headless primitive kernel.
//
// Nothing here creates the kit's DOM. The host renders every part; this module
// turns a primitive's part() result into Solid props, merges the host's props
// and offers the same composition surface React's ./headless does:
// usePrimitive, usePart and createParts.
//
// What a host gets from one part, and how:
//
// - **Accessors, not values.** A Solid component body runs once, so every
//   reader is reactive: `handle.state` is an accessor, and `handle.part(name)`
//   reads the instance's revision before it reads the part, so calling it inside
//   a memo, an effect or a JSX expression re-runs that computation when the
//   primitive's state changes. `usePrimitive`'s options are read the same way:
//   pass an accessor (`usePrimitive(primitive, () => ({ checked: props.checked }))`)
//   and the update effect follows each option. A plain object works, but only
//   its getters are reactive — a value captured once stays captured.
//
// - **The primitive's attributes as Solid props.** The kernel writes DOM names
//   (`data-state`, `aria-checked`, `tabindex`, `class`, ...), which is what Solid
//   takes; no React-style translation table is needed. `false`, `null` and
//   `undefined` are dropped, exactly as the React adapter drops them, so an
//   attribute a primitive turns off disappears instead of becoming "false".
//
// - **The primitive's listeners as native listeners.** A part's `on` record is
//   rendered as `on:<type>` props, which Solid's spread routes straight to
//   addEventListener (web.js:443-445); nothing is delegated and nothing is
//   unwrapped, so a listener sees the same Event object the DOM produced. This
//   is why a part still hears a non-bubbling event and an event on a node that
//   is not connected to the document. A host handler for the same gesture — in
//   any of Solid's spellings, `on:click`, `onClick`, `onclick` — is chained
//   after the primitive's (mergeProps' order), and the merged prop is the
//   primitive's native `on:` one, so the host's handler runs on the element
//   instead of through Solid's delegation. The merged listener keeps one stable
//   identity, so Solid does not re-attach it on every state change.
//
// - **Refs merged, not replaced.** The host may pass a callback ref or a
//   `{ current }` box; several are chained into one callback, so both the host
//   and any other source see the node and neither one silently wins.
//
// - **render and function children.** `render(props, state)` replaces the
//   element; a function child receives the same part state. Both receive
//   reactive proxies: read `props.class` or `state.checked` inside JSX and the
//   read updates in place. Unlike React, `render` and a function child are
//   called once (a Solid part's setup does not rerun, and the render prop
//   itself is read then); a tree that has to branch on state should use
//   `<Show when={state.checked}>` inside it, and a host that swaps the renderer
//   should key the part. This is the one place the Solid contract and the React
//   contract intentionally differ, and it is the idiomatic Solid answer.
//
// - **Portals.** A part marked `portal` is rendered with Solid's `<Portal>`
//   into core's layerRoot(), so an overlay part is not clipped by the host's
//   box. The flag lives in this adapter's part options (`{ portal: true }`) and
//   in a createParts tag definition; a part that already carries `portal: true`
//   is honoured too. Solid's server Portal renders nothing (server.js:822-824),
//   so a portalled part has no server markup — the part exists only on the
//   client. That is Solid's portal model, not a choice made here.
//
// - **Controlled options.** Options are routed by factory.optionNames. An
//   option the host supplied once and then removed is resent as `undefined`
//   rather than dropped; core latches a controlled field, so a value that goes
//   away does not silently turn the field uncontrolled. An option the host never
//   supplied is not sent, so a primitive's `defaults` survive an update.
//
// - **Index and scope.** A part name is a role; a collection renders it more
//   than once. `{ index }` picks one by position and `{ scope }` labels a
//   group; both reach the slot callbacks as PartAddress and are never written
//   on the element.
//
// - **SSR and lifetime.** The instance is created during setup — the kernel is
//   DOM-free, so that is safe on a server — and disposed when Solid disposes
//   the owner. Solid's effects do not run during a server render, so an
//   update effect only ever runs on the client; the initial options are the
//   server's state. Solid's createUniqueId is offered to a primitive that
//   declares an `idSeed` option, so generated ids agree across a server render
//   and hydration.
//
// What this adapter does not do, because core does not expose it:
//
// - A component-owned content/fallback slot (core's SlotDefinition has no
//   children). The host places children on the part it renders.
// - Automatic data-part/data-slot markers. A primitive that wants them writes
//   them in its attrs.
//
// @stable — follows semver.

import {
  Show,
  batch,
  createContext,
  createEffect,
  createMemo,
  createRenderEffect,
  createSignal,
  createUniqueId,
  onCleanup,
  splitProps,
  useContext,
} from "solid-js";
import type { Accessor, JSX } from "solid-js";
import { Dynamic, Portal, assign, isServer } from "solid-js/web";
import { bindPart, layerRoot, sameSelects, unwatched } from "@bevelo/core";
import { FieldContext } from "./field-context";
import type {
  BoundPartHandle,
  PartAddress,
  PrimitiveFactory,
  PrimitiveInput,
  PrimitiveInstance,
  PrimitiveOptions,
  PrimitivePart,
} from "@bevelo/core";

export interface HeadlessHandle<
  Options extends PrimitiveOptions,
  State,
  Api,
> {
  readonly instance: PrimitiveInstance<Options, State, Api>;
  readonly api: Api;
  /**
   * The root part's state, or the raw state when it has no root. An accessor:
   * reading it subscribes the calling computation to the instance.
   */
  readonly state: Accessor<Record<string, unknown>>;
  /**
   * One part, or one repetition of it. The read tracks the instance, so a memo
   * or effect that calls it re-runs when the primitive notifies.
   */
  part(name: string, address?: number | PartAddress): PrimitivePart | undefined;
  /** The revision the adapter is rendering from; bumps on every notify. */
  readonly revision: Accessor<number>;
  /**
   * A stable, document-unique seed for ids the primitive generates. It is
   * Solid's createUniqueId cut down to id-safe characters, so it is the same
   * string on a server render and on the hydration pass.
   */
  readonly idSeed: string;
  /** Whether this build may own DOM: true in the browser build, false on the
   * server. Solid has no public "hydrating" flag, so this is the build target
   * rather than React's useIsClient. */
  readonly isClient: boolean;
}

/**
 * The options a host feeds to usePrimitive.
 *
 * A plain object is read once, except for its own getters; an accessor is read
 * inside the update effect, so each option it touches is tracked. Reactive
 * options therefore need the accessor form — `() => ({ checked: props.checked })`
 * — which is also what createParts' Root does.
 */
export type HeadlessOptionsSource<Options extends PrimitiveOptions> =
  | PrimitiveInput<Options>
  | (() => PrimitiveInput<Options>);

function resolveOptions<Options extends PrimitiveOptions>(
  source: HeadlessOptionsSource<Options>,
): Record<string, unknown> {
  return (typeof source === "function" ? source() : source) as Record<string, unknown>;
}

/**
 * Creates a primitive instance for this component. Options update in place; the
 * instance notifies once, the adapter's revision bumps, and every part reads the
 * new state. There is no element and no DOM ownership.
 *
 * An option that was given once and then removed is resent as `undefined`
 * rather than dropped, because the host's options are the source of truth on
 * every change: dropping it would keep a stale value. An option that was never
 * given is not sent, so a primitive's `defaults` survive.
 *
 * The instance disposes when Solid disposes the owner it was created in.
 */
export function usePrimitive<
  Options extends PrimitiveOptions,
  State,
  Api,
>(
  primitive: PrimitiveFactory<Options, State, Api>,
  options: HeadlessOptionsSource<Options> = {},
): HeadlessHandle<Options, State, Api> {
  const idSeed = createUniqueId().replace(/[^a-zA-Z0-9_-]/gu, "");
  const isClient = !isServer;
  const optionNames = primitive.optionNames;
  const seedsIds = optionNames.includes("idSeed");

  // The initial options are the current ones, not the update payload: an option
  // passed as undefined is not a value, and must not override a default.
  const initial: Record<string, unknown> = {};
  {
    const given = resolveOptions(options);
    for (const key of Object.keys(given)) {
      const value = given[key];
      if (value !== undefined) {
        initial[key] = value;
      }
    }
    if (seedsIds && initial["idSeed"] === undefined) {
      initial["idSeed"] = idSeed;
    }
  }
  const instance = unwatched(() => primitive(initial as PrimitiveInput<Options>));

  const [revision, setRevision] = createSignal(0);
  const bump = (): void => {
    setRevision((value) => value + 1);
  };
  // Every option name this host has supplied at least once. A name in here that
  // is absent from the current options is sent as undefined, so removing a
  // value reaches the primitive instead of leaving its old value behind.
  const seen = new Set<string>();

  createEffect(() => {
    const given = resolveOptions(options);
    const payload: Record<string, unknown> = {};
    for (const key of Object.keys(given)) {
      const value = given[key];
      if (value !== undefined) {
        seen.add(key);
        payload[key] = value;
      }
    }
    for (const key of seen) {
      if (!(key in payload)) {
        payload[key] = undefined;
      }
    }
    if (seedsIds && payload["idSeed"] === undefined) {
      payload["idSeed"] = idSeed;
    }
    instance.update(payload as PrimitiveInput<Options>);
    // `update` notifies for a state change, but a host that swapped a callback
    // only stores the new function (primitive.ts:379-389). Bumping here makes
    // the parts re-read the listener map either way, instead of assuming a
    // notify is the only thing that changes a part.
    bump();
  });

  const partTicks = new Map<
    string,
    {
      readonly read: Accessor<number>;
      readonly check: () => void;
    }
  >();
  if (!isServer) {
    instance.keep();
  }
  // Flush every matching per-part tick together with `revision` inside one
  // Solid `batch` so `createRenderEffect` DOM/attribute updates commit before
  // downstream `createEffect` focus/layout hooks inspect the DOM.
  const unsubscribe = instance.subscribe(() => {
    batch(() => {
      for (const entry of partTicks.values()) {
        entry.check();
      }
      bump();
    });
  });
  onCleanup(() => {
    unsubscribe();
    partTicks.clear();
    instance.release();
    instance.dispose();
  });

  const readPartTick = (name: string, address?: PartAddress): void => {
    const key = JSON.stringify([name, address?.index ?? null, address?.id ?? null, address?.scope ?? null]);
    let entry = partTicks.get(key);
    if (entry === undefined) {
      const [read, setTick] = createSignal(0);
      const at: PartAddress = address ?? {};
      const initialSlot = instance.slotDefinition(name);
      let lastSelected = initialSlot?.selects?.(instance.get(), instance.options(), at);
      let lastPresent = initialSlot?.when?.(instance.get(), instance.options(), at) ?? (initialSlot !== undefined);
      const check = (): void => {
        const currentSlot = instance.slotDefinition(name);
        const stateNow = instance.get();
        const optsNow = instance.options();
        const nextPresent = currentSlot?.when?.(stateNow, optsNow, at) ?? (currentSlot !== undefined);
        if (currentSlot?.selects === undefined) {
          lastPresent = nextPresent;
          setTick((n) => n + 1);
          return;
        }
        const nextSelected = currentSlot.selects(stateNow, optsNow, at);
        if (nextPresent !== lastPresent || !sameSelects(lastSelected, nextSelected)) {
          lastPresent = nextPresent;
          lastSelected = nextSelected;
          setTick((n) => n + 1);
        }
      };
      entry = { read, check };
      partTicks.set(key, entry);
    }
    entry.read();
  };

  return {
    instance,
    api: instance.api,
    state: () => {
      revision();
      const root = instance.part("root");
      return (root?.state ?? instance.get()) as Record<string, unknown>;
    },
    part(name, address) {
      const normalized = typeof address === "number" ? { index: address } : address;
      readPartTick(name, normalized);
      return instance.part(name, address);
    },
    revision,
    idSeed,
    isClient,
  };
}

// ---------------------------------------------------------------------------
// Part props: attributes, native listeners, merged host props
// ---------------------------------------------------------------------------

/** The props a host may hand to usePart, or to a part component. */
export type HeadlessElementProps = Record<string, unknown>;
export type HeadlessPropsSource = HeadlessElementProps | (() => HeadlessElementProps);
export type HeadlessPartRender<State> = (
  props: HeadlessElementProps,
  state: State,
) => JSX.Element;

/** A handle whose exact primitive options, state and api are opaque at a part boundary. */
export type OpaqueHeadlessHandle = HeadlessHandle<PrimitiveOptions, unknown, unknown>;

/**
 * A render function transported across a boundary whose exact part state is opaque.
 * `never` is the bottom type here: every concrete state callback is assignable
 * to it, while the invocation boundary re-establishes the runtime state shape.
 */
export type OpaqueHeadlessPartRender = HeadlessPartRender<never>;

/**
 * Which part, and how, a caller means.
 *
 * A part name is a role, not an identity: a rating renders one star per star
 * and a listbox one option per row. `index` picks the repetition, `id` is a
 * stable repetition identity, `scope` is a caller label the slot sees, and
 * `tag`/`portal` describe where the part goes. None of `index`, `id` or
 * `scope` is written on the element; all reach the slot callbacks in the
 * kernel as PartAddress.
 */
export interface PartOptions {
  /** 0-based position among the parts with this name. */
  readonly index?: number | undefined;
  /** A stable repetition identity the slot may use instead of position. */
  readonly id?: string | undefined;
  /** A caller-defined label the slot may use to group repetitions. */
  readonly scope?: string | undefined;
  /** The tag to render instead of the one the primitive chose. */
  readonly tag?: string | undefined;
  /** Render under core's layerRoot() instead of where the host places it. */
  readonly portal?: boolean | undefined;
  /** Where a portalled part renders instead of core's layerRoot(). */
  readonly mount?: Node | undefined;
}

const PART_INTERNALS = new Set([
  "children",
  "render",
  "handle",
  "index",
  "scope",
  "tag",
  "portal",
]);

/** The primitive's part as Solid props: attrs as-is, listeners native. */
function partProps(part: PrimitivePart): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(part.attrs)) {
    // Same rule as the React adapter: a turned-off attribute disappears rather
    // than becoming the string "false".
    if (value === undefined || value === null || value === false) {
      continue;
    }
    props[name] = value;
  }
  for (const [type, handler] of Object.entries(part.on)) {
    // `on:` is Solid's native path (web.js:443-445): addEventListener on the
    // element itself, the raw Event, no delegation.
    props["on:" + type] = handler;
  }
  return props;
}

/** The host's element props, without the names that describe the part. */
function hostElementProps(host: Record<string, unknown>): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  // Keys first, values second: `children` is a getter that creates the host's
  // child components, and building the attribute map must not run it.
  for (const name of Object.keys(host)) {
    if (PART_INTERNALS.has(name)) {
      continue;
    }
    const value = host[name];
    if (value === undefined) {
      continue;
    }
    props[name] = value;
  }
  return props;
}

/**
 * The host's props for a part: every element prop, plus lazily read children.
 *
 * Reading `children` creates the host's child components, so it must not happen
 * while the attribute map is built — that would recreate them on every state
 * change. A getter defers the read to the one place that inserts children.
 */
function lazyHost(
  element: Record<string, unknown>,
  children: () => unknown,
): Record<string, unknown> {
  const host: Record<string, unknown> = { ...element };
  Object.defineProperty(host, "children", {
    enumerable: true,
    configurable: true,
    get: children,
  });
  return host;
}

/** The event type a Solid event prop names, or undefined for a non-event. */
function eventNameOf(name: string): string | undefined {
  if (name.startsWith("oncapture:")) {
    return "capture:" + name.slice("oncapture:".length).toLowerCase();
  }
  if (name.startsWith("on:")) {
    return name.slice("on:".length).toLowerCase();
  }
  if (/^on[A-Za-z]/u.test(name)) {
    return name.slice(2).toLowerCase();
  }
  return undefined;
}

function mergeStyle(previous: unknown, next: unknown): unknown {
  if (next === undefined) {
    return previous;
  }
  if (typeof previous === "string" || typeof next === "string") {
    return next;
  }
  if (
    previous === null ||
    previous === undefined ||
    typeof previous !== "object" ||
    next === null ||
    typeof next !== "object"
  ) {
    return next;
  }
  return { ...(previous as Record<string, unknown>), ...(next as Record<string, unknown>) };
}

/** One callback ref for several: functions are called, boxes are written. */
function mergeRefs(refs: readonly unknown[]): ((value: unknown) => void) | undefined {
  if (refs.length === 0) {
    return undefined;
  }
  if (refs.length === 1 && typeof refs[0] === "function") {
    return refs[0] as (value: unknown) => void;
  }
  return (value: unknown) => {
    for (const ref of refs) {
      if (ref === null || ref === undefined) {
        continue;
      }
      if (typeof ref === "function") {
        (ref as (value: unknown) => void)(value);
        continue;
      }
      if (typeof ref === "object") {
        (ref as { current?: unknown }).current = value;
      }
    }
  };
}

interface EventCell {
  readonly holder: { run: ((event: Event) => void) | undefined };
  readonly stable: (event: Event) => void;
}

interface EventEntry {
  readonly key: string;
  readonly handlers: ((event: Event) => void)[];
}

/**
 * Later-wins merging with the four exceptions that make composition work:
 * class joins, style merges, refs chain, and an event handler chains after the
 * one already present under the same event type (kit first, host second).
 *
 * Events are matched by type rather than by spelling, so `onClick`,
 * `on:click` and `onclick` all merge into the primitive's `on:click` listener
 * instead of competing with it. The merged listener is a stable function whose
 * body reads the current handlers, so Solid's spread does not detach and
 * re-attach it on every state change.
 */
function createPropMerger() {
  const cells = new Map<string, EventCell>();
  let refCache: { refs: unknown[]; fn: ((value: unknown) => void) | undefined } | undefined;

  const dispatcher = (
    normalized: string,
    handlers: readonly ((event: Event) => void)[],
  ): ((event: Event) => void) => {
    let cell = cells.get(normalized);
    if (cell === undefined) {
      const holder: { run: ((event: Event) => void) | undefined } = { run: undefined };
      cell = {
        holder,
        stable: (event: Event) => {
          holder.run?.(event);
        },
      };
      cells.set(normalized, cell);
    }
    cell.holder.run =
      handlers.length === 1
        ? handlers[0]
        : (event: Event) => {
            // Run host handlers first so `event.preventDefault()` vetoes kit behavior.
            const prevented = (): boolean =>
              (event as { defaultPrevented?: boolean } | undefined)?.defaultPrevented === true;
            const wasPrevented = prevented();
            for (let index = 1; index < handlers.length; index += 1) {
              handlers[index]?.(event);
            }
            if (!wasPrevented && prevented()) {
              return;
            }
            handlers[0]?.(event);
          };
    return cell.stable;
  };

  const chainedRefs = (
    refs: readonly unknown[],
  ): ((value: unknown) => void) | undefined => {
    if (
      refCache !== undefined &&
      refCache.refs.length === refs.length &&
      refCache.refs.every((ref, index) => ref === refs[index])
    ) {
      return refCache.fn;
    }
    const fn = mergeRefs(refs);
    refCache = { refs: [...refs], fn };
    return fn;
  };

  return function merge(
    base: Record<string, unknown>,
    host: Record<string, unknown>,
    extraRefs: readonly unknown[] = [],
  ): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    const events = new Map<string, EventEntry>();
    const refs: unknown[] = [];

    const assign = (name: string, value: unknown): void => {
      if (value === undefined) {
        return;
      }
      if (name === "ref") {
        refs.push(value);
        return;
      }
      if (name === "class" || name === "className") {
        // Solid's class and className are aliases and its server renderer joins
        // them; normalizing keeps the order host-after-kit instead of table
        // order.
        if (typeof value !== "string") {
          out["class"] = value;
          return;
        }
        const previous = out["class"];
        out["class"] =
          typeof previous === "string" && previous !== "" ? previous + " " + value : value;
        return;
      }
      if (name === "style") {
        out["style"] = mergeStyle(out["style"], value);
        return;
      }
      const normalized = typeof value === "function" ? eventNameOf(name) : undefined;
      if (normalized !== undefined) {
        const existing = events.get(normalized);
        if (existing !== undefined) {
          existing.handlers.push(value as (event: Event) => void);
          return;
        }
        events.set(normalized, { key: name, handlers: [value as (event: Event) => void] });
        return;
      }
      out[name] = value;
    };

    for (const [name, value] of Object.entries(base)) {
      assign(name, value);
    }
    for (const [name, value] of Object.entries(host)) {
      assign(name, value);
    }
    for (const ref of extraRefs) {
      assign("ref", ref);
    }
    for (const [normalized, entry] of events) {
      out[entry.key] = dispatcher(normalized, entry.handlers);
    }
    if (refs.length > 0) {
      const ref = chainedRefs(refs);
      if (ref !== undefined) {
        out["ref"] = ref;
      }
    }
    return out;
  };
}

/** Whether this part is rendered outside the host's tree. */
function isPortalPart(part: PrimitivePart | undefined): boolean {
  // The kernel has no portal flag; a part that carries `portal: true` is honoured.
  return part !== undefined && (part as PrimitivePart & { readonly portal?: boolean }).portal === true;
}

/**
 * The baseline Solid's assign() diffs against. assign's style() deletes keys
 * from the `prev` object it is given, so a baseline that shares its style object
 * with the props (the module's BASE_STYLE, or the host's own style prop) would
 * empty that object and every later position write would be lost. The baseline
 * owns a copy of the style record.
 */
function appliedBaseline(props: Record<string, unknown>): Record<string, unknown> {
  const style = props["style"];
  if (style === null || typeof style !== "object") {
    return { ...props };
  }
  return { ...props, style: { ...(style as Record<string, unknown>) } };
}

/**
 * A reactive view over a record that is recomputed on read.
 *
 * A render function (and a function child) is called once in Solid, so the
 * props and state it receives have to stay live on their own. Reading a key
 * reads the current record inside the calling computation, which is what makes
 * `<i {...props} data-state={state.state} />` update in place.
 */
function reactiveRecord<Value>(read: () => Record<string, unknown>): Value {
  return new Proxy({} as Record<string, unknown>, {
    get(_target, key) {
      return (read() as Record<string | symbol, unknown>)[key];
    },
    has(_target, key) {
      return key in read();
    },
    ownKeys() {
      return Reflect.ownKeys(read());
    },
    getOwnPropertyDescriptor(_target, key) {
      const values = read();
      if (!Object.prototype.hasOwnProperty.call(values, key)) {
        return undefined;
      }
      return {
        configurable: true,
        enumerable: true,
        get() {
          return (read() as Record<string | symbol, unknown>)[key];
        },
      };
    },
  }) as Value;
}

/** The tag and portal flag a createParts definition supplies. */
function definitionTag(definition: string | { readonly tag?: string } | undefined): string | undefined {
  return typeof definition === "string" ? definition : definition?.tag;
}

function definitionPortal(
  definition: string | { readonly portal?: boolean } | undefined,
): boolean | undefined {
  return typeof definition === "string" ? undefined : definition?.portal;
}

// ---------------------------------------------------------------------------
// usePart
// ---------------------------------------------------------------------------

/**
 * Renders one part of a primitive. The host's props win per the merge rules:
 * class joins, style merges, events chain after the primitive's, refs chain.
 * `render` replaces the element; a function child receives the part's state.
 *
 * The fifth argument is either a tag (`usePart(handle, "thumb", props, render,
 * "i")`) or a PartOptions object (`{ index: 2, portal: true }`), because a
 * repeated part has to name its position and a tag override is the common case.
 *
 * Every call reads the instance through the handle, so a part rendered by a
 * component that is not the one calling usePrimitive still follows state
 * changes.
 */
export function usePart<State = Record<string, unknown>>(
  handle: OpaqueHeadlessHandle,
  name: string,
  props: HeadlessPropsSource = {},
  render?: HeadlessPartRender<State>,
  tagOrOptions?: string | PartOptions,
  extraOptions?: PartOptions,
): JSX.Element {
  const source = props;
  const readHost = (): Record<string, unknown> =>
    typeof source === "function" ? source() : source;

  const readOptions = (): PartOptions =>
    typeof tagOrOptions === "string"
      ? { ...extraOptions, tag: tagOrOptions }
      : { ...tagOrOptions, ...extraOptions };

  const address = (): number | PartAddress | undefined => {
    const options = readOptions();
    const at: { index?: number; id?: string; scope?: string } = {};
    if (options.index !== undefined) {
      at.index = options.index;
    }
    if (options.id !== undefined) {
      at.id = options.id;
    }
    if (options.scope !== undefined) {
      at.scope = options.scope;
    }
    return at.index === undefined && at.id === undefined && at.scope === undefined ? undefined : at;
  };

  const readPart = (): PrimitivePart | undefined => handle.part(name, address());
  const tag = (): string => readOptions().tag ?? readPart()?.tag ?? "div";
  const portalled = (): boolean => readOptions().portal ?? isPortalPart(readPart());
  const mountTarget = (): Node => readOptions().mount ?? layerRoot();

  const merge = createPropMerger();

  // A control inside a `Field` with no name of its own is named and described by it.
  const field = useContext(FieldContext);
  const linked = (merged: Record<string, unknown>): Record<string, unknown> => {
    if (field === undefined || field.instance === (handle.instance as unknown)) {
      return merged;
    }
    field.revision();
    return Object.assign(merged, field.api.linksFor(tag(), merged));
  };

  const stateProxy = reactiveRecord<State>(
    () => (readPart()?.state ?? {}) as Record<string, unknown>,
  );

  // Solid's spread() reads props inside a render effect. Passing a plain object
  // freezes the attributes at the moment usePart ran, so tabindex/aria-*/data-*
  // changes never reach the element. The proxy makes every read go through
  // elementProps(), and reading the part subscribes to the instance revision.
  const dynamicElementProps = reactiveRecord<Record<string, unknown>>(() => elementProps());

  // A function child is called once per function identity, not on every state
  // change: the reactive state it receives keeps its own tree live, and
  // re-calling it would replace the nodes instead of updating them.
  let functionChild: { readonly source: unknown; readonly rendered: unknown } | undefined;
  const resolvedChildren = (): unknown => {
    const children = readHost()["children"];
    if (typeof children !== "function") {
      return children;
    }
    if (functionChild === undefined || functionChild.source !== children) {
      functionChild = {
        source: children,
        rendered: (children as (state: State) => unknown)(stateProxy),
      };
    }
    return functionChild.rendered;
  };

  // The element's own ref is part of the merged props rather than a separate
  // `ref=` on Dynamic: Dynamic's spread takes the later source's ref, so a host
  // ref would otherwise replace it and node would stay undefined.
  let node: HTMLElement | undefined;
  let boundHandle: BoundPartHandle | undefined;
  let keyPrev: Record<string, unknown> | undefined;
  const nodeRef = (element: Element | null): void => {
    const next = element instanceof HTMLElement ? element : undefined;
    // The merged ref is a new function whenever the host's props are read, so
    // Solid's spread re-calls this with the same element. Re-snapshotting then
    // would replace the applied baseline and hide the next key delta.
    if (next === node) return;
    boundHandle?.dispose();
    boundHandle = undefined;
    node = next;
    keyPrev = node === undefined ? undefined : appliedBaseline(elementProps());
    if (node !== undefined) {
      boundHandle = bindPart(handle.instance, name, node, address() as PartAddress | undefined, {
        attaches: "all",
      });
    }
  };
  onCleanup(() => {
    boundHandle?.dispose();
    boundHandle = undefined;
  });

  const elementProps = (): Record<string, unknown> => {
    const part = readPart();
    if (part === undefined) {
      return {};
    }
    return linked(merge(partProps(part), hostElementProps(readHost()), [nodeRef]));
  };

  const renderProps = (): Record<string, unknown> => {
    const part = readPart();
    if (part === undefined) {
      return {};
    }
    return linked(merge(partProps(part), hostElementProps(readHost())));
  };

  // The render function sees the host's `children` as React's does, but reading
  // it creates the host's child components, so it is exposed lazily: reading an
  // attribute must not build them.
  const renderChildren = (): unknown => readHost()["children"];
  const renderHost = new Proxy({} as Record<string, unknown>, {
    get(_target, key) {
      if (key === "children") {
        return renderChildren();
      }
      return (renderProps() as Record<string | symbol, unknown>)[key];
    },
    has(_target, key) {
      if (key === "children") {
        return "children" in readHost();
      }
      return key in renderProps();
    },
    ownKeys() {
      const keys = Object.keys(renderProps());
      if ("children" in readHost()) {
        keys.push("children");
      }
      return keys;
    },
    getOwnPropertyDescriptor(_target, key) {
      if (key === "children") {
        if (!("children" in readHost())) {
          return undefined;
        }
        return { configurable: true, enumerable: true, get: () => renderChildren() };
      }
      if (!Object.prototype.hasOwnProperty.call(renderProps(), key)) {
        return undefined;
      }
      return {
        configurable: true,
        enumerable: true,
        get: () => (renderProps() as Record<string | symbol, unknown>)[key],
      };
    },
  });

  // A proxy carries value changes, but Solid's spread enumerates the key set
  // once. Track the key set separately and let assign() apply the delta when a
  // key appears or disappears; a value-only change never remounts the element.
  const keySignature = createMemo(() =>
    Object.keys(elementProps()).sort().join("\u0000"),
  );
  createRenderEffect(() => {
    keySignature();
    const element = node;
    if (element === undefined) return;
    const props = elementProps();
    if (keyPrev === undefined) {
      keyPrev = appliedBaseline(props);
      return;
    }
    assign(element, props, false, true, keyPrev, true);
  });

  // Notify slot `bind` post-commit listeners after Solid updates DOM attributes.
  createEffect(() => {
    readPart();
    if (node !== undefined) {
      boundHandle?.sync(address() as PartAddress | undefined);
    }
  });

  const element = (): JSX.Element => (
    <Dynamic component={tag()} {...dynamicElementProps}>
      {resolvedChildren()}
    </Dynamic>
  );

  const content = (): JSX.Element =>
    render === undefined ? element() : render(renderHost, stateProxy);

  return (
    <Show when={readPart()}>
      {(_current) => {
        // Show passes the value (as an accessor) to a children function; both
        // branches below read the part again through the reactive accessor, so
        // the argument is not needed. It is declared because Show's types
        // reject a zero-arg child (flow.d.ts:39).
        const body = content();
        return (
          <Show when={portalled()} fallback={body}>
            <Portal mount={mountTarget()}>{body}</Portal>
          </Show>
        );
      }}
    </Show>
  );
}

// ---------------------------------------------------------------------------
// createParts
// ---------------------------------------------------------------------------

type Pascal<Name extends string> = Name extends `${infer Head}-${infer Tail}`
  ? `${Capitalize<Head>}${Pascal<Tail>}`
  : Capitalize<Name>;

/** A part's tag, or its tag plus where it renders. */
export type HeadlessPartDefinition =
  | string
  | {
      readonly tag?: string;
      readonly portal?: boolean;
    };

export type HeadlessRootProps<Options extends PrimitiveOptions> = PrimitiveInput<Options> & {
  children?: JSX.Element | ((state: Record<string, unknown>) => JSX.Element);
  render?: HeadlessPartRender<Record<string, unknown>>;
  /** Render the root as this tag instead of the primitive's. */
  tag?: string;
  /** Render the root under the layer root (an overlay's own root). */
  portal?: boolean;
  // The tag is the host's choice, so the ref's element type is not knowable
  // here; a callback ref that names its node must stay assignable.
  ref?: unknown;
  [key: string]: unknown;
};

export type HeadlessRootPropsOf<F> =
  F extends PrimitiveFactory<infer Options, any, any>
    ? HeadlessRootProps<Options>
    : HeadlessRootProps<PrimitiveOptions>;

type HeadlessPartCommonProps = {
  handle?: OpaqueHeadlessHandle | undefined;
  /** Which repetition, when the primitive renders this name more than once. */
  index?: number | undefined;
  /** A caller label the slot receives alongside the repetition. */
  scope?: string | undefined;
  /** Render the part as this tag instead of the primitive's. */
  tag?: string | undefined;
  /** Render the part under the layer root. */
  portal?: boolean | undefined;
  ref?: unknown;
};

/**
 * The contextual part surface. Until primitive definitions carry a slot-state
 * map, the adapter can only offer the root record shape here; the second
 * overload on HeadlessPartComponent transports a narrower host callback.
 */
export type HeadlessPartProps = HeadlessPartCommonProps & {
  children?: JSX.Element | ((state: Record<string, unknown>) => JSX.Element);
  render?: HeadlessPartRender<Record<string, unknown>> | undefined;
} & Record<string, unknown>;

/** The opaque overload: accepts a render or child written for any concrete part state. */
export type OpaqueHeadlessPartProps = HeadlessPartCommonProps & {
  children?: JSX.Element | ((state: never) => JSX.Element);
  render?: OpaqueHeadlessPartRender | undefined;
} & Record<string, unknown>;

export type HeadlessPartComponent = {
  (props: HeadlessPartProps): JSX.Element;
  (props: OpaqueHeadlessPartProps): JSX.Element;
};

/** Component-specific DOM binding for a composition root. */
export type HeadlessRootBinding<Options extends PrimitiveOptions, State, Api> = (
  handle: HeadlessHandle<Options, State, Api>,
) => unknown;

export interface HeadlessPartsOptions<Options extends PrimitiveOptions, State, Api> {
  /** Runs in Root and returns the binding's root ref, when it needs one. */
  readonly useRootBinding?: HeadlessRootBinding<Options, State, Api>;
}

export type HeadlessParts<
  Options extends PrimitiveOptions,
  Tags extends Record<string, HeadlessPartDefinition>,
  State = unknown,
  Api = unknown,
> = {
  Root: (props: HeadlessRootProps<Options>) => JSX.Element;
  useHandle: () => HeadlessHandle<Options, State, Api>;
} & {
  [K in keyof Tags as K extends "root" ? never : Pascal<K & string>]: HeadlessPartComponent;
};

/**
 * Composition by context: Root creates the instance, every other part reads
 * it from context. Every element is the host's, with the primitive's attributes
 * and listeners on it.
 *
 * A tag is either a string or `{ tag?, portal? }`; a part prop of the same name
 * (`tag`, `portal`) wins over the definition, and `index`/`scope` select a
 * repetition. `Root` routes props by `primitive.optionNames`: anything else is
 * an element prop, so `aria-*`, `class`, `ref` and data attributes reach the
 * element rather than the primitive.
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
  const Context = createContext<HeadlessHandle<Options, State, Api> | undefined>(undefined);
  const optionNames = new Set(primitive.optionNames);
  const definitions = tags as Record<string, HeadlessPartDefinition | undefined>;

  // The root part is created inside the provider, not before it, so the parts a
  // host nests under Root — and the context they read — are created under the
  // provider's owner. Solid creates components eagerly, unlike React's
  // createElement, so order matters here.
  interface RootContentProps {
    readonly handle: HeadlessHandle<Options, State, Api>;
    readonly host: () => Record<string, unknown>;
    readonly render: HeadlessPartRender<Record<string, unknown>> | undefined;
    readonly options: PartOptions;
  }

  function RootContent(props: RootContentProps): JSX.Element {
    return usePart(
      props.handle as unknown as HeadlessHandle<PrimitiveOptions, unknown, unknown>,
      "root",
      props.host,
      props.render,
      props.options,
    );
  }

  function Root(props: HeadlessRootProps<Options>): JSX.Element {
    const [specials, rest] = splitProps(props as Record<string, unknown>, [
      "children",
      "render",
      "handle",
      "index",
      "scope",
      "tag",
      "portal",
    ]) as [Record<string, unknown>, Record<string, unknown>];
    const [options, element] = splitProps(rest, [
      ...optionNames,
    ]) as [Record<string, unknown>, Record<string, unknown>];
    const handle = usePrimitive(
      primitive,
      () => options as unknown as PrimitiveInput<Options>,
    );
    const definition = definitions["root"];
    const partOptions: PartOptions = {
      get tag() {
        const value = specials["tag"];
        return typeof value === "string" ? value : definitionTag(definition);
      },
      get portal() {
        return typeof specials["portal"] === "boolean"
          ? specials["portal"]
          : definitionPortal(definition);
      },
    };
    const bindingRef = partsOptions.useRootBinding?.(handle);
    const host = (): Record<string, unknown> => {
      const merged = lazyHost(element, () => specials["children"]);
      if (bindingRef === undefined) {
        return merged;
      }
      const hostRef = merged["ref"];
      const ref = mergeRefs(hostRef === undefined ? [bindingRef] : [bindingRef, hostRef]);
      if (ref !== undefined) {
        merged["ref"] = ref;
      }
      return merged;
    };
    return (
      <Context.Provider value={handle}>
        <RootContent
          handle={handle}
          host={host}
          render={specials["render"] as HeadlessPartRender<Record<string, unknown>> | undefined}
          options={partOptions}
        />
      </Context.Provider>
    );
  }
  Object.defineProperty(Root, "name", { value: pascal(primitive.name), configurable: true });

  const parts: Record<string, (props: HeadlessPartProps) => JSX.Element> = {
    Root: Root as unknown as (props: HeadlessPartProps) => JSX.Element,
  };
  for (const [name, definition] of Object.entries(definitions)) {
    if (name === "root") {
      continue;
    }
    function Part(props: HeadlessPartProps): JSX.Element {
      const [specials, element] = splitProps(props as Record<string, unknown>, [
        "children",
        "render",
        "handle",
        "index",
        "itemId",
        "scope",
        "tag",
        "portal",
      ]) as [Record<string, unknown>, Record<string, unknown>];
      const presented = useContext(Context);
      const given = specials["handle"] as
        | HeadlessHandle<PrimitiveOptions, unknown, unknown>
        | undefined;
      const handle = given ?? (presented as unknown as HeadlessHandle<PrimitiveOptions, unknown, unknown> | undefined);
      if (handle === undefined) {
        throw new Error("<" + pascal(name) + "> must be rendered inside <Root>.");
      }
      const partOptions: PartOptions = {
        get index() {
          return typeof specials["index"] === "number" ? specials["index"] : undefined;
        },
        get id() {
          return typeof specials["itemId"] === "string" ? specials["itemId"] : undefined;
        },
        get scope() {
          return typeof specials["scope"] === "string" ? specials["scope"] : undefined;
        },
        get tag() {
          const value = specials["tag"];
          return typeof value === "string" ? value : definitionTag(definition);
        },
        get portal() {
          return typeof specials["portal"] === "boolean"
            ? specials["portal"]
            : definitionPortal(definition);
        },
      };
      const host = (): Record<string, unknown> => lazyHost(element, () => specials["children"]);
      return usePart(
        handle,
        name,
        host,
        specials["render"] as HeadlessPartRender<Record<string, unknown>> | undefined,
        partOptions,
      );
    }
    Object.defineProperty(Part, "name", { value: pascal(name), configurable: true });
    parts[pascal(name)] = Part;
  }
  const useHandle = (): HeadlessHandle<Options, State, Api> => {
    const handle = useContext(Context);
    if (handle === undefined) {
      throw new Error("createParts parts must render inside their Root.");
    }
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
