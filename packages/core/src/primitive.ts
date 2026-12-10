// A headless primitive: options in, state, slots, live DOM binding, and
// lifecycle out.
//
// A primitive owns:
// - options: schema-typed inputs the host passes to the root
// - state: committed state plus optional `live` keys that write straight to
//   mounted DOM without triggering framework re-renders
// - api: the imperative surface parts, bindings, and controllers call
// - slots: named parts returning attributes, listeners, fine-grained `selects`,
//   `live` attributes, and optional `bind(el, ctx)` hooks for DOM behaviors
//
// `attrs()`, `state()`, and `when()` remain completely DOM-free so SSR and
// headless unit tests run without a browser. `bind()` runs only when an adapter
// mounts a real element and the instance is awake.
//
// @stable

import type { AgentActionSpecs, AgentContract } from "./kernel/agent-hooks";
import type { AttrValue } from "./description";
import {
  destroyInstance,
  isUnwatched,
  keepInstance,
  onLifecycleDestroy,
  releaseInstance,
  unwatched,
  whenKept,
  withLifecycle,
} from "./kernel/keep";
import { schemaOptionNames } from "./kernel/schema";
import type { PropKind, PropSchema, PropSpec } from "./kernel/schema";
import { sameSelects } from "./kernel/selects";

export type { PropKind, PropSchema, PropSpec, PropSpecObject } from "./kernel/schema";

export type OptionKind = PropKind;
export type OptionSpec = Record<string, PropSpec>;
export type PrimitiveOptions = Record<string, unknown>;

const EMPTY: Record<string, any> = {};

/**
 * The options a caller may pass to a factory or an update.
 *
 * `undefined` is explicit here: an adapter resends the host's props every
 * render, so a controlled prop that went away arrives as `undefined`, and a
 * callback the host removed arrives the same way. It is not the same as leaving
 * the key out, which keeps the previous value.
 */
export type PrimitiveInput<Options extends PrimitiveOptions> = {
  [Key in keyof Options]?: Options[Key] | undefined;
};

/**
 * Which repetition of a part a caller means.
 *
 * A part name is a role, not an identity: a rating renders one star part per
 * star and a listbox one option part per row. `index` picks one of them and
 * `scope` lets the caller group repetitions it already knows about (a row, a
 * panel) without the kernel learning what a row is. Neither is interpreted by
 * the kernel; both reach the slot callbacks unchanged.
 */
export interface PartAddress {
  /** 0-based position among the parts with this name. */
  readonly index?: number;
  /** A caller-defined label the slot may use to group repetitions. */
  readonly scope?: string;
}

type EventArgs<Options extends PrimitiveOptions, Name extends keyof Options & string> =
  NonNullable<Options[Name]> extends (...args: infer Args) => unknown ? Args : never;

/**
 * Calls a host callback option with its own payload.
 *
 * Returns whether a callback was present.
 */
export type PrimitiveEmit<Options extends PrimitiveOptions> = <
  Name extends keyof Options & string,
>(
  name: Name,
  ...args: EventArgs<Options, Name>
) => boolean;

/** The context a slot handler receives. */
export interface PrimitivePartContext<Options extends PrimitiveOptions, State, Api> {
  readonly api: Api;
  readonly state: State;
  readonly options: Options;
  /** Calls a host callback option with its payload. */
  readonly emit: PrimitiveEmit<Options>;
}

/** The context passed to a slot's browser-only `bind(el, ctx)` hook. */
export interface PrimitiveBoundContext<Options extends PrimitiveOptions, State, Api> {
  readonly api: Api;
  readonly get: () => State;
  readonly options: () => Options;
  readonly emit: PrimitiveEmit<Options>;
  readonly address: () => PartAddress;
  readonly subscribe: (listener: () => void) => () => void;
  readonly subscribeLive: (listener: () => void) => () => void;
  /**
   * Hears a render change before every `subscribe` listener, the renderers
   * included. A binding that answers a change with state of its own, like an
   * exit phase for a close, uses it so the renderer commits both in one pass.
   */
  readonly subscribeFirst?: (listener: () => void) => () => void;
  /** Folds input into the instance's options; a binding's channel for platform facts. */
  readonly update: (next: PrimitiveInput<Options>) => void;
  /** Runs after an adapter commits updated part attributes to DOM (`bound.sync()`). */
  readonly onCommit?: (listener: () => void) => () => void;
}

/**
 * The behavior-only portion of a bound context. Shared DOM behaviors observe
 * state and invoke the primitive api, but do not update options or emit host
 * callbacks; omitting those input-facing methods keeps the context assignable
 * across a primitive family's more specific option types.
 */
export type PrimitiveBehaviorContext<Options extends PrimitiveOptions, State, Api> = Omit<
  PrimitiveBoundContext<Options, State, Api>,
  "emit" | "update"
>;

/** Agent integration metadata declared on a primitive. */
export interface PrimitiveAgentConfig<State, Api = Record<string, unknown>> {
  /** Slot name(s) that anchor the agent component registration (defaults to `"root"` and portal slots). */
  readonly slot?: string | readonly string[];
  /** The api methods an agent may invoke, with their arguments. A method left
   * out is not published: a primitive with no `actions` offers agents gestures
   * only. */
  readonly actions?: AgentActionSpecs<Api>;
  /** Whether the component's value is secret (`[redacted]`). */
  readonly secret?: boolean;
  /** Optional predicate controlling whether an agent sees this instance now. */
  shown?(state: State): boolean;
  /** Optional value read/restore contract enabling semantic `value` reporting and `undo()`. */
  contract?(ctx: {
    readonly api: Api;
    readonly get: () => State;
  }): AgentContract;
}

/** One named part of a primitive. */
export interface SlotDefinition<
  Options extends PrimitiveOptions,
  State,
  Api,
  Props extends object = Record<string, unknown>,
  SlotState = Record<string, unknown>,
> {
  /** The tag the default renderer uses. A host may replace it. */
  readonly tag?: string;
  /** Explicit WAI-ARIA role for this part. Emitted automatically into attrs. */
  readonly role?: string;
  /** Schema of per-part props accepted by this slot. */
  readonly props?: PropSchema<Props>;
  /** Whether adapters should portal this part into the layer root. */
  readonly portal?: boolean;
  /** Omit the part entirely while this is false. */
  readonly when?: (state: State, options: Options, address: PartAddress) => boolean;
  /** The state a render function receives for this part. */
  readonly state?: (
    state: State,
    options: Options,
    address: PartAddress,
  ) => SlotState;
  /** Attributes written on the host element (pure, SSR-safe). */
  readonly attrs?: (
    state: State,
    options: Options,
    address: PartAddress,
  ) => Record<string, AttrValue>;
  /**
   * Attributes written directly to the bound element on live or render changes
   * without triggering a framework re-render.
   */
  readonly live?: (
    state: State,
    options: Options,
    address: PartAddress,
  ) => Record<string, AttrValue>;
  /**
   * Fine-grained dependency tuple for `subscribePart`. When declared, part
   * subscribers only hear notifications when this tuple changes.
   */
  readonly selects?: (
    state: State,
    options: Options,
    address: PartAddress,
  ) => readonly unknown[];
  /** Native listeners. Adapters attach or merge them with host-first ordering. */
  readonly on?: (
    state: State,
    options: Options,
    ctx: PrimitivePartContext<Options, State, Api>,
    address: PartAddress,
  ) => Record<string, (event: Event) => void>;
  /** Shorthand activation handler for click (and Enter/Space on non-buttons). */
  readonly press?: (
    ctx: PrimitivePartContext<Options, State, Api>,
    event: Event,
    address: PartAddress,
  ) => void;
  /** Browser-only element binding hook; returns an optional cleanup function. */
  readonly bind?: (
    el: HTMLElement,
    ctx: PrimitiveBoundContext<Options, State, Api>,
  ) => (() => void) | void;
}

export interface PrimitivePart<State = Record<string, unknown>> {
  readonly tag: string;
  readonly role?: string;
  readonly portal?: boolean;
  readonly attrs: Record<string, AttrValue>;
  readonly liveAttrs?: Record<string, AttrValue>;
  readonly on: Record<string, (event: Event) => void>;
  readonly state: State;
  /** The repetition this part is, when the caller addressed one. */
  readonly index?: number;
  /** The caller's scope label, when it gave one. */
  readonly scope?: string;
}

/** What a primitive api implementation can read and write. */
export interface PrimitiveApiContext<Options extends PrimitiveOptions, State> {
  readonly get: () => State;
  readonly set: (next: Partial<State>) => void;
  readonly options: () => Options;
  readonly notify: () => void;
  /** Calls a host callback option with its payload. */
  readonly emit: PrimitiveEmit<Options>;
  /** React to render-state transitions; the listener runs after each notify. */
  readonly subscribe: (listener: () => void) => () => void;
  /** Register work that runs while the instance is kept and awake in a browser. */
  readonly whenKept: (start: () => (() => void) | void) => void;
  /** Register cleanup to run once when the instance is permanently disposed. */
  readonly onDestroy: (cleanup: () => void) => void;
}

export interface PrimitiveDefinition<Options extends PrimitiveOptions, State, Api> {
  readonly name: string;
  /** Typed runtime option schema (single source of truth for optionNames & web). */
  readonly options?: PropSchema<Options>;
  /** Defaults for options the host leaves out. */
  readonly defaults?: Partial<Options>;
  /** Every option name, including callbacks without a default. */
  readonly optionNames?: readonly string[];
  /** Options whose presence makes the matching state field controlled. */
  readonly controlled?: readonly (keyof Options & string)[];
  /** State keys that update live DOM bindings only without bumping render version. */
  readonly live?: readonly (keyof State & string)[];
  /** When true on creation, defers `whenKept` and slot `bind` until woken. */
  readonly asleep?: (options: Options) => boolean;
  /** Agent surface metadata for automatic registration on bound elements. */
  readonly agent?: PrimitiveAgentConfig<State, Api>;
  readonly state: (options: Options) => State;
  /** Fold options into state on every update; return undefined to leave it. */
  readonly sync?: (options: Options, state: State) => Partial<State> | undefined;
  readonly api?: (context: PrimitiveApiContext<Options, State>) => Api;
  readonly slots: (
    state: State,
    options: Options,
  ) => Record<string, SlotDefinition<Options, State, Api, any, any>>;
}

export interface PrimitiveInstance<Options extends PrimitiveOptions, State, Api> {
  readonly name: string;
  readonly api: Api;
  readonly agentConfig?: PrimitiveAgentConfig<State, Api>;
  readonly options: () => Options;
  get(): State;
  /**
   * One part, or one repetition of it. `index` is 0-based and only meaningful
   * for a name the primitive renders more than once; `scope` is the caller's
   * own label. The part carries whichever address it was asked for.
   */
  part(name: string, address?: number | PartAddress): PrimitivePart | undefined;
  /** Look up a slot definition for binding/schema inspection. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  slotDefinition(name: string): SlotDefinition<any, any, any, any, any> | undefined;
  /** Calls an event option with its payload. */
  emit: PrimitiveEmit<Options>;
  update(next: PrimitiveInput<Options>): void;
  subscribe(listener: () => void): () => void;
  /** Like `subscribe`, but heard before every `subscribe` listener. */
  subscribeFirst(listener: () => void): () => void;
  /** Subscribe to live-only and render state transitions without bumping version(). */
  subscribeLive(listener: () => void): () => void;
  /** Subscribe to a single part; respects `slot.selects` when declared. */
  subscribePart(name: string, listener: () => void, address?: number | PartAddress): () => void;
  version(): number;
  keep(): void;
  release(): void;
  wake(): void;
  isAwake(): boolean;
  dispose(): void;
}

/**
 * Definitions are factories: each call makes an independent instance with its
 * own options, state and api.
 */
export type PrimitiveFactory<Options extends PrimitiveOptions, State, Api> = ((
  options?: PrimitiveInput<Options>,
) => PrimitiveInstance<Options, State, Api>) & {
  readonly name: string;
  readonly defaults: Partial<Options>;
  readonly optionNames: readonly string[];
  readonly schema: Partial<Record<string, PropSpec>>;
};

export function definePrimitive<
  Options extends PrimitiveOptions,
  State,
  Api = Record<string, never>,
>(definition: PrimitiveDefinition<Options, State, Api>): PrimitiveFactory<Options, State, Api> {
  const schemaRecord = (definition.options ?? {}) as Record<string, PropSpec>;
  const optionNames = new Set<string>(
    definition.optionNames ??
      (definition.options !== undefined
        ? schemaOptionNames(schemaRecord)
        : Object.keys(definition.defaults ?? {})),
  );
  for (const key of schemaOptionNames(schemaRecord)) {
    optionNames.add(key);
  }
  const controlledOrder = definition.controlled ?? [];
  const liveKeys = new Set<string>(definition.live ?? []);

  const create = (given: PrimitiveInput<Options> = {}): PrimitiveInstance<Options, State, Api> => {
    const initialOptions: Record<string, unknown> = { ...definition.defaults };
    for (const key in given) {
      const value = given[key];
      if (value !== undefined) {
        initialOptions[key] = value;
      }
    }
    let options = initialOptions as Options;
    let state = definition.state(options);
    let revision = 0;
    let awake = definition.asleep === undefined ? true : !definition.asleep(options);
    // An asleep primitive constructed outside `unwatched()` in a DOM context is
    // logically kept once it wakes, but its `whenKept` hooks must stay deferred
    // until `wake()` fires (invariant: HooksActiveIffKeptAndAwake).
    let kept = !awake && !isUnwatched() && typeof document !== "undefined";
    const firstListeners = new Set<() => void>();
    const listeners = new Set<() => void>();
    const liveListeners = new Set<() => void>();

    const runAll = (set: Set<() => void>): void => {
      if (set.size > 0) {
        for (const listener of Array.from(set)) {
          listener();
        }
      }
    };

    const notifyLive = (): void => {
      runAll(liveListeners);
    };

    const notify = (): void => {
      revision += 1;
      runAll(firstListeners);
      runAll(listeners);
      notifyLive();
    };

    const get = (): State => state;
    // A controlled field is controlled from the moment the host supplies it and
    // stays controlled when a later update passes undefined. Releasing it would
    // make a local write visible while the host still believes it owns the
    // value, which is the mismatch this rule exists to prevent.
    const controlledKeys = new Set<string>();
    const latchControlled = (source: Options): void => {
      for (const key of controlledOrder) {
        if (source[key] !== undefined) {
          controlledKeys.add(key);
        }
      }
    };
    latchControlled(options);

    const patchState = (partial: Partial<State>, writableOnly: boolean): number => {
      const p = partial as Record<string, unknown>;
      const current = state as unknown as Record<string, unknown>;
      let kind = 0;
      for (const key in p) {
        if (writableOnly && controlledKeys.has(key)) continue;
        if (!Object.is(current[key], p[key])) kind |= liveKeys.has(key) ? 1 : 2;
      }
      if (kind === 0) return 0;
      const nextState: Record<string, unknown> = { ...current };
      for (const key in p) {
        if (!writableOnly || !controlledKeys.has(key)) nextState[key] = p[key];
      }
      state = nextState as State;
      return kind;
    };

    const set = (next: Partial<State>): void => {
      const kind = patchState(next, true);
      if (kind & 2) notify();
      else if (kind & 1) notifyLive();
    };

    const optionsOf = (): Options => options;
    const emit = ((name: string, ...args: unknown[]) => {
      const handler = (options as Record<string, unknown>)[name];
      if (typeof handler !== "function") {
        return false;
      }
      (handler as (...input: unknown[]) => unknown)(...args);
      return true;
    }) as PrimitiveEmit<Options>;

    const buildInstance = (): PrimitiveInstance<Options, State, Api> => withLifecycle(() => {
      const wake = (): void => {
        if (awake) {
          return;
        }
        awake = true;
        if (kept) {
          keepInstance(instanceRef);
        }
        notifyLive();
      };

      const api = definition.api === undefined
        ? ({} as Api)
        : definition.api({
            get,
            set,
            options: optionsOf,
            notify,
            emit,
            subscribe(listener) {
              listeners.add(listener);
              return () => {
                listeners.delete(listener);
              };
            },
            whenKept,
            onDestroy: onLifecycleDestroy,
          });

      const resolveAddress = (address?: number | PartAddress, name?: string): PartAddress => {
        if (address === undefined) return EMPTY;
        const at: PartAddress = typeof address === "number" ? { index: address } : address;
        if (at.index !== undefined && (!Number.isInteger(at.index) || at.index < 0)) {
          throw new Error(
            `${definition.name}: part("${name ?? ""}") index must be a non-negative integer, ` +
              `got ${at.index}.`,
          );
        }
        return at;
      };

      let cachedSlotsState: State | undefined;
      let cachedSlotsOptions: Options | undefined;
      let cachedSlotsMap: Record<string, SlotDefinition<Options, State, Api, any, any>> | undefined;

      const slotDefinition = (
        name: string,
      ): SlotDefinition<Options, State, Api, any, any> | undefined => {
        if (
          cachedSlotsMap === undefined ||
          cachedSlotsState !== state ||
          cachedSlotsOptions !== options
        ) {
          cachedSlotsState = state;
          cachedSlotsOptions = options;
          cachedSlotsMap = definition.slots(state, options);
        }
        return cachedSlotsMap[name];
      };

      const buildOn = (
        slot: SlotDefinition<Options, State, Api, any, any>,
        at: PartAddress,
      ): Record<string, (event: Event) => void> => {
        if (slot.on === undefined && slot.press === undefined) {
          return EMPTY;
        }
        const ctx: PrimitivePartContext<Options, State, Api> = { api, state, options, emit };
        const rawOn = slot.on?.(state, options, ctx, at);
        if (awake && slot.press === undefined) {
          return rawOn ?? EMPTY;
        }
        const composed: Record<string, (event: Event) => void> = {};
        if (rawOn !== undefined) {
          for (const type in rawOn) {
            const handler = rawOn[type]!;
            composed[type] = (event: Event) => {
              wake();
              handler(event);
            };
          }
        }
        if (slot.press !== undefined) {
          const onPress = slot.press;
          const prevClick = composed["click"];
          composed["click"] = (event: Event) => {
            wake();
            prevClick?.(event);
            if (!event.defaultPrevented) {
              onPress(ctx, event, at);
            }
          };
          const tag = slot.tag ?? "div";
          if (tag !== "button") {
            const prevKeydown = composed["keydown"];
            composed["keydown"] = (event: Event) => {
              wake();
              prevKeydown?.(event);
              if (event.defaultPrevented) {
                return;
              }
              const key = (event as { key?: unknown }).key;
              if (key === "Enter" || key === " ") {
                event.preventDefault();
                onPress(ctx, event, at);
              }
            };
          }
        }
        return composed;
      };

      const part = (name: string, address?: number | PartAddress): PrimitivePart | undefined => {
        const at = resolveAddress(address, name);
        const slot = slotDefinition(name);
        if (slot === undefined) {
          return undefined;
        }
        if (slot.when !== undefined && !slot.when(state, options, at)) {
          return undefined;
        }
        const slotAttrs = slot.attrs?.(state, options, at) ?? EMPTY;
        const liveAttrs = slot.live?.(state, options, at);
        const mergedAttrs: Record<string, AttrValue> =
          slot.role === undefined && liveAttrs === undefined
            ? slotAttrs
            : Object.assign(slot.role === undefined ? {} : { role: slot.role }, slotAttrs, liveAttrs);
        return {
          tag: slot.tag ?? "div",
          ...(slot.role === undefined ? EMPTY : { role: slot.role }),
          ...(slot.portal === undefined ? EMPTY : { portal: slot.portal }),
          attrs: mergedAttrs,
          ...(liveAttrs === undefined ? EMPTY : { liveAttrs }),
          on: buildOn(slot, at),
          state: slot.state?.(state, options, at) ?? (state as unknown as Record<string, unknown>),
          ...(at.index === undefined ? EMPTY : { index: at.index }),
          ...(at.scope === undefined ? EMPTY : { scope: at.scope }),
        };
      };

      const instanceRef: PrimitiveInstance<Options, State, Api> = {
        name: definition.name,
        api,
        ...(definition.agent === undefined ? {} : { agentConfig: definition.agent }),
        options: optionsOf,
        get,
        part,
        slotDefinition,
        emit,
        update(next) {
          const previous = options as Record<string, unknown>;
          const defaults = definition.defaults as Record<string, unknown> | undefined;
          const incoming = next as Record<string, unknown>;
          const optVal = (key: string): unknown => {
            const raw = incoming[key];
            return raw === undefined && defaults !== undefined && key in defaults
              ? defaults[key]
              : raw;
          };
          let changed = false;
          let anyDiff = false;
          for (const key in incoming) {
            const resolved = optVal(key);
            const before = previous[key];
            if (Object.is(resolved, before)) {
              continue;
            }
            anyDiff = true;
            // A fresh callback identity is not a state change. Keeping the old
            // one would call a stale closure; keeping the new one without a
            // render is what every adapter does.
            if (!(typeof resolved === "function" && typeof before === "function")) {
              changed = true;
            }
          }
          let controlledDiff = false;
          if (controlledOrder.length > 0) {
            const currentState = state as Record<string, unknown>;
            for (const key of controlledOrder) {
              const value = incoming[key];
              if (value !== undefined) {
                controlledKeys.add(key);
                if (!Object.is(currentState[key], value)) {
                  controlledDiff = true;
                }
              }
            }
          }
          if (!anyDiff && !controlledDiff && (awake || definition.asleep === undefined)) {
            return;
          }
          if (anyDiff) {
            const merged: Record<string, unknown> = { ...previous };
            for (const key in incoming) {
              merged[key] = optVal(key);
            }
            options = merged as Options;
          }
          if (!awake && definition.asleep !== undefined && !definition.asleep(options)) {
            awake = true;
            if (kept) {
              keepInstance(instanceRef);
            }
          }
          if (!changed && !controlledDiff && definition.sync === undefined) {
            return;
          }
          let stateKind = 0;
          if (definition.sync !== undefined) {
            const synced = definition.sync(options, state);
            if (synced !== undefined) {
              stateKind |= patchState(synced, true);
            }
          }
          if (controlledDiff) {
            const controlled: Record<string, unknown> = {};
            for (const key of controlledOrder) {
              const value = incoming[key];
              if (value !== undefined) {
                controlled[key] = value;
              }
            }
            stateKind |= patchState(controlled as Partial<State>, false);
          }
          if (changed || (stateKind & 2)) {
            notify();
          } else if (stateKind & 1) {
            notifyLive();
          }
        },
        subscribe(listener) {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
        subscribeFirst(listener) {
          firstListeners.add(listener);
          return () => {
            firstListeners.delete(listener);
          };
        },
        subscribeLive(listener) {
          liveListeners.add(listener);
          return () => {
            liveListeners.delete(listener);
          };
        },
        subscribePart(name, listener, address) {
          const at = resolveAddress(address, name);
          const initialSlot = slotDefinition(name);
          let lastSelected = initialSlot?.selects?.(state, options, at);
          let lastPresent = initialSlot?.when?.(state, options, at) ?? (initialSlot !== undefined);
          return instanceRef.subscribe(() => {
            const currentSlot = slotDefinition(name);
            const nextPresent =
              currentSlot?.when?.(state, options, at) ?? (currentSlot !== undefined);
            if (currentSlot?.selects === undefined) {
              lastPresent = nextPresent;
              listener();
              return;
            }
            const nextSelected = currentSlot.selects(state, options, at);
            if (nextPresent !== lastPresent || !sameSelects(lastSelected, nextSelected)) {
              lastPresent = nextPresent;
              lastSelected = nextSelected;
              listener();
            }
          });
        },
        version: () => revision,
        keep() {
          kept = true;
          if (awake) {
            keepInstance(instanceRef);
          }
        },
        release() {
          kept = false;
          releaseInstance(instanceRef);
        },
        wake,
        isAwake: () => awake,
        dispose() {
          kept = false;
          firstListeners.clear();
          listeners.clear();
          liveListeners.clear();
          destroyInstance(instanceRef);
        },
      };
      return instanceRef;
    });

    const instance = awake ? buildInstance() : unwatched(buildInstance);

    return instance;
  };

  Object.defineProperty(create, "name", { value: definition.name });
  return Object.assign(create, {
    defaults: definition.defaults ?? {},
    optionNames: [...optionNames],
    schema: schemaRecord,
  });
}
