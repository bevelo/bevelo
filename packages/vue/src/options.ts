// A primitive's option schema, spelled the Vue way.
//
// Every component declares its props, its emits and its `v-model` bindings from
// the primitive it wraps, so a Vue host reaches every option the primitive
// declares without the wrapper listing them by hand:
//
// - **Value options become props.** A `boolean` option is a `Boolean` prop (so
//   `<Tree disabled>` works), everything else is an untyped prop. Every one
//   defaults to `undefined`, so the primitive's own default applies when the
//   host leaves it out.
// - **Event options become emits.** `onOpenChange` is the `openChange` event
//   (`@open-change` in a template), with the primitive's payload as the event's
//   arguments. An option and the aliases it answers to (`onChange` and
//   `onValueChange`) all emit on the same gesture.
// - **Models.** `{ modelValue: ["value", "onChange"] }` makes `v-model` drive the
//   `value` option and emit `update:modelValue` with the event's first argument;
//   `{ open: ["open", "onOpenChange"] }` makes `v-model:open` work. The option's
//   own prop keeps working beside the model.
//
// A callback is handed to the primitive only while the host listens for it,
// because some primitives read a callback's presence as a mode (a step list is
// interactive only when someone handles `select`).
//
// @experimental — the shape may change in any minor release.

import { getCurrentInstance, onBeforeUpdate, shallowRef } from "vue";
import type { PropType } from "vue";
import { canonicalEventName, propKindOf, unwatched } from "@bevelo/core";
import type { PrimitiveFactory, PrimitiveInput, PrimitiveOptions, PropSpec } from "@bevelo/core";

type AnyFunction = (...args: never[]) => unknown;

/** Option names Vue spells another way: content is a slot, ids come from `useId`. */
type VueOwned = "children" | "idSeed";

/** The option names that are host events: `on` plus an upper-case letter, holding a function. */
export type EventKeys<Options> = {
  [Key in keyof Options & string]-?: Key extends `on${infer Rest}`
    ? Rest extends Capitalize<Rest>
      ? Rest extends ""
        ? never
        : NonNullable<Options[Key]> extends AnyFunction
          ? Key
          : never
      : never
    : never;
}[keyof Options & string];

/** `onOpenChange` -> `openChange`. */
export type EventName<Key extends string> = Key extends `on${infer Rest}` ? Uncapitalize<Rest> : never;

type Args<Fn> = Fn extends (...args: infer Values) => unknown ? Values : never;

/** One model: the option it drives and the event that reports it. */
export type ModelSpec<Options> = readonly [option: keyof Options & string, event: EventKeys<Options>];

/** Model name -> spec. `modelValue` is the default `v-model`; any other name is `v-model:<name>`. */
export type ModelMap<Options> = { readonly [name: string]: ModelSpec<Options> };

/** One `undefined`-defaulted prop declaration. */
type OptionalProp<Value> = { type: PropType<Exclude<Value, undefined>>; default: undefined };

/**
 * The reading-direction probe a roving primitive accepts, spelled out: core
 * declares it under a type name its public entry does not export, and a
 * published declaration file cannot name that.
 */
type DirectionProbe = (input: unknown) => "ltr" | "rtl";

/** The props a primitive's value options declare. */
export type OptionProps<Options> = {
  [Key in Exclude<keyof Options & string, EventKeys<Options> | VueOwned>]-?: Key extends "directionForKey"
    ? OptionalProp<DirectionProbe>
    : OptionalProp<Options[Key]>;
};

/** Props a model adds when its name is not already an option (`modelValue`). */
export type ModelProps<Options, Models extends ModelMap<Options>> = {
  [Name in keyof Models & string as Name extends keyof Options ? never : Name]: OptionalProp<
    Options[Models[Name][0]]
  >;
};

/** The emits a primitive's event options declare, with the primitive's payloads. */
export type OptionEmits<Options> = {
  [Key in EventKeys<Options> as EventName<Key>]: (...args: Args<NonNullable<Options[Key]>>) => true;
};

/** `update:<name>` for each model, carrying the reporting event's first argument. */
export type ModelEmits<Options, Models extends ModelMap<Options>> = {
  [Name in keyof Models & string as `update:${Name}`]: (
    value: Args<NonNullable<Options[Models[Name][1]]>>[0],
  ) => true;
};

/** What `vueOptions` returns: declarations for `defineComponent`, and the binder for `usePrimitive`. */
export interface VueOptions<Options extends PrimitiveOptions, Models extends ModelMap<Options>> {
  readonly props: OptionProps<Options> & ModelProps<Options, Models>;
  readonly emits: OptionEmits<Options> & ModelEmits<Options, Models>;
  /**
   * The options getter for `usePrimitive`: every declared prop, the model
   * values, an emitter for each event the host listens to, then `extra()` on
   * top for options the wrapper derives itself. Call it in `setup`.
   */
  bind(props: object, extra?: () => Record<string, unknown>): () => Record<string, unknown>;
}

function capitalize(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function hyphenate(name: string): string {
  return name.replace(/\B([A-Z])/gu, "-$1").toLowerCase();
}

/** `onOpenChange` -> `openChange`. */
export function eventName(option: string): string {
  return option.charAt(2).toLowerCase() + option.slice(3);
}

function isEventOption(name: string, spec: PropSpec): boolean {
  return propKindOf(spec) === "callback" && /^on[A-Z]/u.test(name);
}

/**
 * Whether the primitive folds `alias` onto `canonical`. The schema lists both
 * names either way, and a primitive may keep an alias as its own event (a tree
 * grid's `onExpandedChange` is expansion, its `onChange` is selection), so the
 * answer comes from a throwaway instance rather than the shared name table.
 */
function folds<Options extends PrimitiveOptions, State, Api>(
  primitive: PrimitiveFactory<Options, State, Api>,
  alias: string,
  canonical: string,
): boolean {
  const marker = (): void => {};
  const probe = unwatched(() => primitive({ [alias]: marker } as PrimitiveInput<Options>));
  const folded = (probe.options() as Record<string, unknown>)[canonical] === marker;
  probe.dispose();
  return folded;
}

/** The vnode prop names Vue's `emit` reads for one event. */
function listenerKeys(event: string): string[] {
  const keys = new Set([`on${capitalize(event)}`, `on${capitalize(hyphenate(event))}`]);
  for (const key of [...keys]) keys.add(`${key}Once`);
  return [...keys];
}

/**
 * Declares a component's props, emits and models from its primitive's schema.
 * Pass the result's `props` and `emits` to `defineComponent` (spread beside the
 * wrapper's own), and its `bind(props)` to `usePrimitive`.
 */
export function vueOptions<
  Options extends PrimitiveOptions,
  State,
  Api,
  const Models extends ModelMap<Options> = Record<never, never>,
>(primitive: PrimitiveFactory<Options, State, Api>, models?: Models): VueOptions<Options, Models> {
  const schema = primitive.schema as Record<string, PropSpec>;
  const modelEntries = Object.entries((models ?? {}) as ModelMap<Options>);
  const props: Record<string, { type: unknown; default: undefined }> = {};
  const emits: Record<string, () => true> = {};
  const valueKeys: string[] = [];
  // Canonical event name -> the event options of this primitive in its group.
  const groups = new Map<string, string[]>();

  for (const [name, spec] of Object.entries(schema)) {
    if (name === "children" || name === "idSeed") continue;
    if (isEventOption(name, spec)) {
      emits[eventName(name)] = () => true;
      const canonical = canonicalEventName(name);
      const key =
        canonical !== undefined && canonical in schema && folds(primitive, name, canonical) ? canonical : name;
      groups.set(key, [...(groups.get(key) ?? []), name]);
      continue;
    }
    valueKeys.push(name);
    props[name] = { type: propKindOf(spec) === "boolean" ? Boolean : null, default: undefined };
  }
  for (const [name, [option]] of modelEntries) {
    emits[`update:${name}`] = () => true;
    if (!(name in props)) {
      props[name] = { type: props[option]?.type ?? null, default: undefined };
    }
  }

  const bind: VueOptions<Options, Models>["bind"] = (given, extra) => {
    const values = given as Record<string, unknown>;
    const instance = getCurrentInstance();
    const emit = (event: string, ...args: unknown[]): void => {
      (instance?.emit as ((event: string, ...args: unknown[]) => void) | undefined)?.(event, ...args);
    };

    // One emitter per event group: every name in the group, plus the models the
    // group reports.
    const emitters = new Map<string, (...args: unknown[]) => void>();
    const groupEvents = new Map<string, string[]>();
    for (const [key, members] of groups) {
      const events = members.map(eventName);
      const updates = modelEntries
        .filter(([, [, event]]) => members.includes(event))
        .map(([name]) => `update:${name}`);
      groupEvents.set(key, [...events, ...updates]);
      emitters.set(key, (...args: unknown[]) => {
        for (const event of events) emit(event, ...args);
        for (const update of updates) emit(update, args[0]);
      });
    }

    const listening = (): string => {
      const vnodeProps = (instance?.vnode.props ?? {}) as Record<string, unknown>;
      const heard: string[] = [];
      for (const [key, events] of groupEvents) {
        if (events.some((event) => listenerKeys(event).some((prop) => vnodeProps[prop] != null))) {
          heard.push(key);
        }
      }
      return heard.join(",");
    };
    // Listeners are not reactive props: re-read them when the parent re-renders
    // this component, and re-run the options only when the set changed.
    const heard = shallowRef(listening());
    onBeforeUpdate(() => {
      const next = listening();
      if (next !== heard.value) heard.value = next;
    });

    return () => {
      const options: Record<string, unknown> = {};
      for (const key of valueKeys) options[key] = values[key];
      for (const [name, [option]] of modelEntries) {
        if (name !== option && values[name] !== undefined) options[option] = values[name];
      }
      for (const key of heard.value === "" ? [] : heard.value.split(",")) {
        const emitter = emitters.get(key);
        for (const member of groups.get(key) ?? []) options[member] = emitter;
      }
      return extra === undefined ? options : { ...options, ...extra() };
    };
  };

  return {
    props: props as unknown as VueOptions<Options, Models>["props"],
    emits: emits as unknown as VueOptions<Options, Models>["emits"],
    bind,
  };
}
