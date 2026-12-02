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
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import type { AgentContract } from "./agent";
import type { AttrValue } from "./description";
import { aliasesOf, canonicalEventName } from "./event-names";
import type { CanonicalEventName, EventNameAliases } from "./event-names";
import {
  destroyInstance,
  keepInstance,
  onLifecycleDestroy,
  releaseInstance,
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
 * The callback is found by its canonical name: an alias resolves to it once, so
 * a host that declared both names still gets one call. Returns whether a
 * callback was present.
 */
export type PrimitiveEmit<Options extends PrimitiveOptions> = <
  Name extends keyof Options & string,
>(
  name: Name,
  ...args: EventArgs<Options, Name>
) => boolean;

/**
 * The event options that answer to an older name.
 *
 * Only the pairs ./event-names declares are legal: every alias is both an
 * option of this primitive and an alias of the canonical name. A canonical name
 * the primitive does not declare has nothing to fold. The factory rejects an
 * illegal pair at definition time, and the type rejects one at compile time.
 */
export type PrimitiveAliases<Options extends PrimitiveOptions> = Partial<{
  readonly [Name in CanonicalEventName]: readonly (
    & EventNameAliases[Name][number]
    & keyof Options
    & string
  )[];
}>;

/** The context a slot handler receives. */
export interface PrimitivePartContext<Options extends PrimitiveOptions, State, Api> {
  readonly api: Api;
  readonly state: State;
  readonly options: Options;
  /** Calls a host callback option with its payload, alias-aware. */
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
  /** Folds input into the instance's options; a binding's channel for platform facts. */
  readonly update: (next: PrimitiveInput<Options>) => void;
  /** Runs after an adapter commits updated part attributes to DOM (`bound.sync()`). */
  readonly onCommit?: (listener: () => void) => () => void;
}

/** Agent integration metadata declared on a primitive. */
export interface PrimitiveAgentConfig<State, Api = Record<string, unknown>> {
  /** Slot name(s) that anchor the agent component registration (defaults to `"root"` and portal slots). */
  readonly slot?: string | readonly string[];
  /** Api method names an agent may invoke directly. */
  readonly actions?: readonly string[];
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
  /** Calls a host callback option with its payload, alias-aware. */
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
  /**
   * Older names an event option also answers to. Only the pairs ./event-names
   * declares are accepted. One gesture calls the canonical callback once, even
   * when the host passed both names.
   */
  readonly aliasedAs?: PrimitiveAliases<Options>;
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
  /** Options with aliases folded: the canonical name and every alias hold the
   * same callback. */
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
  /** Calls an event option with its payload; an alias resolves once. */
  emit: PrimitiveEmit<Options>;
  update(next: PrimitiveInput<Options>): void;
  subscribe(listener: () => void): () => void;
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
  const aliasEntries = Object.entries(definition.aliasedAs ?? {}) as [
    string,
    readonly string[],
  ][];
  const aliasOf = new Map<string, string>();
  for (const [canonical, aliases] of aliasEntries) {
    if (aliasesOf(canonical).length === 0) {
      throw new Error(
        `${definition.name}: "${canonical}" is not a canonical event name in event-names; ` +
          `aliasedAs must be keyed by one.`,
      );
    }
    for (const alias of aliases) {
      const owner = canonicalEventName(alias);
      if (owner !== canonical) {
        const because =
          owner === undefined
            ? "it is not an alias in event-names"
            : `it is an alias of "${owner}"`;
        throw new Error(
          `${definition.name}: "${alias}" cannot be an alias of "${canonical}" — ${because}.`,
        );
      }
      if (aliasOf.has(alias)) {
        throw new Error(`${definition.name}: "${alias}" is declared as an alias twice.`);
      }
      aliasOf.set(alias, canonical);
    }
  }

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
  for (const [canonical, aliases] of aliasEntries) {
    // Both names are options: a host may pass either, and the adapter routes
    // props by this list.
    optionNames.add(canonical);
    for (const alias of aliases) {
      optionNames.add(alias);
    }
  }
  const controlledOrder = definition.controlled ?? [];
  const liveKeys = new Set<string>(definition.live ?? []);

  const create = (given: PrimitiveInput<Options> = {}): PrimitiveInstance<Options, State, Api> => {
    const fold = (options: Options): Options => {
      if (aliasEntries.length === 0) {
        return options;
      }
      const folded: Record<string, unknown> = { ...options };
      for (const [canonical, aliases] of aliasEntries) {
        let value = folded[canonical];
        if (value === undefined) {
          for (const alias of aliases) {
            const candidate = folded[alias];
            if (candidate !== undefined) {
              value = candidate;
              break;
            }
          }
        }
        if (value === undefined) {
          continue;
        }
        // The canonical name wins when the host passed both; every name in the
        // group holds the same function so a gesture is one call under any name.
        folded[canonical] = value;
        for (const alias of aliases) {
          folded[alias] = value;
        }
      }
      return folded as Options;
    };

    const definedInitialInput = Object.fromEntries(
      Object.entries(given).filter(([, value]) => value !== undefined),
    ) as PrimitiveInput<Options>;
    let raw = { ...definition.defaults, ...definedInitialInput } as Options;
    let options = fold(raw);
    let state = definition.state(options);
    let revision = 0;
    let awake = definition.asleep === undefined ? true : !definition.asleep(options);
    let kept = false;
    const listeners = new Set<() => void>();
    const liveListeners = new Set<() => void>();
    const keptHooks: (() => (() => void) | void)[] = [];

    const notifyLive = (): void => {
      for (const listener of [...liveListeners]) {
        listener();
      }
    };

    const notify = (): void => {
      revision += 1;
      for (const listener of [...listeners]) {
        listener();
      }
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

    const set = (next: Partial<State>): void => {
      const partial: Record<string, unknown> = {};
      let hasRenderDiff = false;
      let hasLiveDiff = false;
      const current = state as unknown as Record<string, unknown>;
      for (const [key, value] of Object.entries(next)) {
        // A controlled field is written by the host's prop, not by the
        // primitive. The primitive still reports the request through its
        // callback; the host decides whether the next prop arrives.
        if (controlledKeys.has(key)) {
          continue;
        }
        partial[key] = value;
        if (!Object.is(current[key], value)) {
          if (liveKeys.has(key)) {
            hasLiveDiff = true;
          } else {
            hasRenderDiff = true;
          }
        }
      }
      if (!hasRenderDiff && !hasLiveDiff) {
        return;
      }
      state = { ...state, ...partial } as State;
      if (hasRenderDiff) {
        notify();
      } else {
        notifyLive();
      }
    };

    const optionsOf = (): Options => options;
    const emit = ((name: string, ...args: unknown[]) => {
      const canonical = aliasOf.get(name) ?? name;
      const handler = (options as Record<string, unknown>)[canonical];
      if (typeof handler !== "function") {
        return false;
      }
      (handler as (...input: unknown[]) => unknown)(...args);
      return true;
    }) as PrimitiveEmit<Options>;

    const instance = withLifecycle(() => {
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

      const registerKept = (start: () => (() => void) | void): void => {
        keptHooks.push(start);
        whenKept(start);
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
            whenKept: registerKept,
            onDestroy: onLifecycleDestroy,
          });

      const resolveAddress = (address?: number | PartAddress, name?: string): PartAddress => {
        const at: PartAddress = typeof address === "number" ? { index: address } : address ?? {};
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
        const ctx: PrimitivePartContext<Options, State, Api> = { api, state, options, emit };
        const rawOn = slot.on?.(state, options, ctx, at) ?? {};
        const composed: Record<string, (event: Event) => void> = {};
        for (const [type, handler] of Object.entries(rawOn)) {
          composed[type] = (event: Event) => {
            wake();
            handler(event);
          };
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
        const slotAttrs = slot.attrs?.(state, options, at) ?? {};
        const liveAttrs = slot.live?.(state, options, at);
        const mergedAttrs: Record<string, AttrValue> = {
          ...(slot.role === undefined ? {} : { role: slot.role }),
          ...slotAttrs,
          ...(liveAttrs ?? {}),
        };
        return {
          tag: slot.tag ?? "div",
          ...(slot.role === undefined ? {} : { role: slot.role }),
          ...(slot.portal === undefined ? {} : { portal: slot.portal }),
          attrs: mergedAttrs,
          ...(liveAttrs === undefined ? {} : { liveAttrs }),
          on: buildOn(slot, at),
          state: slot.state?.(state, options, at) ?? (state as unknown as Record<string, unknown>),
          ...(at.index === undefined ? {} : { index: at.index }),
          ...(at.scope === undefined ? {} : { scope: at.scope }),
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
          const previous = options;
          const mergedRaw: Record<string, unknown> = { ...raw, ...next };
          if (definition.defaults !== undefined) {
            const defaults = definition.defaults as Record<string, unknown>;
            for (const [key, value] of Object.entries(next)) {
              if (value === undefined && key in defaults) {
                mergedRaw[key] = defaults[key];
              }
            }
          }
          raw = mergedRaw as Options;
          options = fold(raw);
          const changed = Object.keys(next).some((key) => {
            const value = options[key as keyof Options];
            const before = previous[key as keyof Options];
            // A fresh callback identity is not a state change. Keeping the old
            // one would call a stale closure; keeping the new one without a
            // render is what every adapter does.
            if (typeof value === "function" && typeof before === "function") {
              return false;
            }
            return !Object.is(value, before);
          });
          latchControlled(raw);
          if (!awake && definition.asleep !== undefined && !definition.asleep(options)) {
            awake = true;
            if (kept) {
              keepInstance(instanceRef);
            }
          }
          let renderChanged = false;
          let liveChanged = false;
          const apply = (partial: Partial<State>, writableOnly: boolean): void => {
            const writable: Record<string, unknown> = {};
            let localRender = false;
            let localLive = false;
            for (const [key, value] of Object.entries(partial)) {
              // sync folds options into state; it must not overwrite a field the
              // host controls. The controlled fold below is the only writer.
              if (writableOnly && controlledKeys.has(key)) {
                continue;
              }
              writable[key] = value;
              if (!Object.is((state as Record<string, unknown>)[key], value)) {
                if (liveKeys.has(key)) {
                  localLive = true;
                } else {
                  localRender = true;
                }
              }
            }
            if (localRender || localLive) {
              state = { ...state, ...writable } as State;
              if (localRender) {
                renderChanged = true;
              } else {
                liveChanged = true;
              }
            }
          };
          if (definition.sync !== undefined) {
            const synced = definition.sync(options, state);
            if (synced !== undefined) {
              apply(synced, true);
            }
          }
          if (controlledOrder.length > 0) {
            const controlled: Record<string, unknown> = {};
            for (const key of controlledOrder) {
              const value = next[key];
              if (value !== undefined) {
                controlled[key] = value;
              }
            }
            if (Object.keys(controlled).length > 0) {
              apply(controlled as Partial<State>, false);
            }
          }
          if (changed || renderChanged) {
            notify();
          } else if (liveChanged) {
            notifyLive();
          }
        },
        subscribe(listener) {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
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
          listeners.clear();
          liveListeners.clear();
          destroyInstance(instanceRef);
        },
      };
      return instanceRef;
    });

    return instance;
  };

  Object.defineProperty(create, "name", { value: definition.name });
  return Object.assign(create, {
    defaults: definition.defaults ?? {},
    optionNames: [...optionNames],
    schema: schemaRecord,
  });
}
