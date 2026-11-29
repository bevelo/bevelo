// A headless primitive: options in, state and parts out. No view, no DOM.
//
// This is the UI SDK-shaped core. A primitive owns:
//
// - options: the values the host passes to the root
// - state: what the interaction has produced so far
// - api: the imperative surface parts and controllers call
// - slots: named parts, each a pure function of (state, options) returning
//   attributes, listeners and the state a render function receives
//
// Rendering belongs to an adapter. React's usePart/createParts read `part()`
// and put the result on a host-owned element, so the host chooses every tag and
// there is never a second DOM tree to keep in sync.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { aliasesOf, canonicalEventName } from "./event-names";
import type { CanonicalEventName, EventNameAliases } from "./event-names";
import type { AttrValue } from "./description";

export type OptionKind = "boolean" | "string" | "number" | "callback" | "value";
export type OptionSpec = Record<string, OptionKind>;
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
  /** A caller-defined label the slot may use to tell groups apart. */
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

/** One named part of a primitive. */
export interface SlotDefinition<Options extends PrimitiveOptions, State, Api> {
  /** The tag the default renderer uses. A host may replace it. */
  readonly tag?: string;
  /** Omit the part entirely while this is false. */
  readonly when?: (state: State, options: Options, address: PartAddress) => boolean;
  /** The state a render function receives for this part. */
  readonly state?: (
    state: State,
    options: Options,
    address: PartAddress,
  ) => Record<string, unknown>;
  /** Attributes written on the host element. */
  readonly attrs?: (
    state: State,
    options: Options,
    address: PartAddress,
  ) => Record<string, AttrValue>;
  /** Native listeners. Adapters translate the names they can carry. */
  readonly on?: (
    state: State,
    options: Options,
    ctx: PrimitivePartContext<Options, State, Api>,
    address: PartAddress,
  ) => Record<string, (event: Event) => void>;
}

export interface PrimitivePart<State = Record<string, unknown>> {
  readonly tag: string;
  readonly attrs: Record<string, AttrValue>;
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
}

export interface PrimitiveDefinition<Options extends PrimitiveOptions, State, Api> {
  readonly name: string;
  /** Defaults for options the host leaves out. */
  readonly defaults?: Partial<Options>;
  /** Every option name, including callbacks without a default. */
  readonly optionNames?: readonly string[];
  /** Options whose presence makes the matching state field controlled. */
  readonly controlled?: readonly (keyof Options & string)[];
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
  ) => Record<string, SlotDefinition<Options, State, Api>>;
}

export interface PrimitiveInstance<Options extends PrimitiveOptions, State, Api> {
  readonly name: string;
  readonly api: Api;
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
  /** Calls an event option with its payload; an alias resolves once. */
  emit: PrimitiveEmit<Options>;
  update(next: PrimitiveInput<Options>): void;
  subscribe(listener: () => void): () => void;
  version(): number;
  dispose(): void;
}

/**
 * Definitions are factories: each call makes an independent instance with its
 * own options, state and api. There is no DOM, no renderer and no view.
 */
export type PrimitiveFactory<Options extends PrimitiveOptions, State, Api> = ((
  options?: PrimitiveInput<Options>,
) => PrimitiveInstance<Options, State, Api>) & {
  readonly name: string;
  readonly defaults: Partial<Options>;
  readonly optionNames: readonly string[];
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

  const optionNames = new Set<string>(
    definition.optionNames ?? Object.keys(definition.defaults ?? {}),
  );
  for (const [canonical, aliases] of aliasEntries) {
    // Both names are options: a host may pass either, and the adapter routes
    // props by this list.
    optionNames.add(canonical);
    for (const alias of aliases) {
      optionNames.add(alias);
    }
  }
  const controlledOrder = definition.controlled ?? [];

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
    const listeners = new Set<() => void>();

    const notify = (): void => {
      revision += 1;
      for (const listener of [...listeners]) {
        listener();
      }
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
      for (const [key, value] of Object.entries(next)) {
        // A controlled field is written by the host's prop, not by the
        // primitive. The primitive still reports the request through its
        // callback; the host decides whether the next prop arrives.
        if (!controlledKeys.has(key)) {
          partial[key] = value;
        }
      }
      const current = state as unknown as Record<string, unknown>;
      let differs = false;
      for (const key of Object.keys(partial)) {
        if (!Object.is(current[key], partial[key])) {
          differs = true;
          break;
        }
      }
      if (!differs) {
        return;
      }
      state = { ...state, ...partial } as State;
      notify();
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

    const api = definition.api === undefined
      ? ({} as Api)
      : definition.api({ get, set, options: optionsOf, notify, emit });

    const part = (name: string, address?: number | PartAddress): PrimitivePart | undefined => {
      const at: PartAddress = typeof address === "number" ? { index: address } : address ?? {};
      if (at.index !== undefined && (!Number.isInteger(at.index) || at.index < 0)) {
        throw new Error(
          `${definition.name}: part("${name}") index must be a non-negative integer, ` +
            `got ${at.index}.`,
        );
      }
      const slot = definition.slots(state, options)[name];
      if (slot === undefined) {
        return undefined;
      }
      if (slot.when !== undefined && !slot.when(state, options, at)) {
        return undefined;
      }
      return {
        tag: slot.tag ?? "div",
        attrs: slot.attrs?.(state, options, at) ?? {},
        on: slot.on?.(state, options, { api, state, options, emit }, at) ?? {},
        state: slot.state?.(state, options, at) ?? (state as unknown as Record<string, unknown>),
        ...(at.index === undefined ? {} : { index: at.index }),
        ...(at.scope === undefined ? {} : { scope: at.scope }),
      };
    };

    const instance: PrimitiveInstance<Options, State, Api> = {
      name: definition.name,
      api,
      options: optionsOf,
      get,
      part,
      emit,
      update(next) {
        const previous = options;
        const changed = Object.keys(next).some((key) => {
          const value = next[key as keyof Options];
          const before = previous[key as keyof Options];
          // A fresh callback identity is not a state change. Keeping the old
          // one would call a stale closure; keeping the new one without a
          // render is what every adapter does.
          if (typeof value === "function" && typeof before === "function") {
            return false;
          }
          return !Object.is(value, before);
        });
        raw = { ...raw, ...next } as Options;
        options = fold(raw);
        latchControlled(raw);
        let stateChanged = false;
        const apply = (partial: Partial<State>, writableOnly: boolean): void => {
          const writable: Record<string, unknown> = {};
          let differs = false;
          for (const [key, value] of Object.entries(partial)) {
            // sync folds options into state; it must not overwrite a field the
            // host controls. The controlled fold below is the only writer.
            if (writableOnly && controlledKeys.has(key)) {
              continue;
            }
            writable[key] = value;
            if (!Object.is((state as Record<string, unknown>)[key], value)) {
              differs = true;
            }
          }
          if (differs) {
            state = { ...state, ...writable } as State;
            stateChanged = true;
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
        if (changed || stateChanged) {
          notify();
        }
      },
      subscribe(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      version: () => revision,
      dispose() {
        listeners.clear();
      },
    };
    return instance;
  };

  Object.defineProperty(create, "name", { value: definition.name });
  return Object.assign(create, {
    defaults: definition.defaults ?? {},
    optionNames: [...optionNames],
  });
}
