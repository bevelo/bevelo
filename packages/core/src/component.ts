// Components: props in, an element out, an api to drive it.
//
// A component definition is three declarations and one function:
//
//   props    what the host may pass, with defaults; the props type is derived
//            from it, so it is written once
//   machine  the interaction as states and events (optional: a stateless
//            component has none)
//   setup    creates the machine and signals, returns the view and the api
//   view     a pure function of props, machine state and signals
//
// The runtime does the rest: props are a signal, machine state is a signal,
// view re-runs whenever anything it read changes, the DOM is patched, and
// everything is disposed through one scope.
//
// One props rule lives here too: a prop may have two names. A component declares
// the DOM-idiomatic one and lists the name it used to have
// (`onClick: prop.fn<Handler>().aliasedAs("onPress")`); defineComponent adds the
// alias prop from the one table in ./event-names, and props resolution folds both
// onto the same callback with the canonical name winning, so a host writes either
// name and a gesture is reported once.
//
// Two consequences are deliberate:
//
// - There is no "part" abstraction in this contract. A component that owns its
//   DOM (button, slider, avatar) describes it here; a component that augments
//   host markup (dialog, tabs, menu) belongs to a different, attaching layer.
//   Making one abstraction serve both is where a lot of awkward shapes come
//   from.
// - Nothing here knows about React or custom elements. An adapter wraps an
//   instance: React inserts `instance.element` and calls `update`, a custom
//   element does the same from attributes. The component itself never has a
//   hook only one host could call.
//
// @stable — follows semver.

import type { CanonicalEventName } from "./event-names";
import { canonicalEventName } from "./event-names";
import { createIdSequence, withIdSequence } from "./id";
import type { IdOptions, IdSequence } from "./id";
import type { Cleanup } from "./signal";
import { atom, batch, createScope, untrack } from "./signal";
import type { Atom, ReadonlySignal, Scope } from "./signal";
import type { Description } from "./render";
import { create as createDom, update as updateDom } from "./render";
import type { Machine, MachineSpec, Send, StateName } from "./machine";
import { createMachine } from "./machine";
import { registerAgentComponent, unregisterAgentComponent } from "./agent";
import type { AgentContract } from "./agent";

/**
 * A prop declaration. The phantom field carries the value type; `Aliases` carries
 * the other names the prop answers to, as literals so the props type can list
 * them.
 */
export interface PropSpec<Value, Aliases extends readonly string[] = readonly string[]> {
  readonly kind: "boolean" | "text" | "number" | "choice" | "fn" | "list" | "data";
  readonly default: Value | undefined;
  readonly choices?: readonly string[];
  /**
   * The old names this prop also answers to, when it is an event prop.
   *
   * Set by `aliasedAs`; `withEventAliases` is what turns them into props. A pair
   * is declared in ./event-names, and this field names the one alias or two a
   * component actually had, so a props table lists the names that work rather than
   * every synonym in the table.
   */
  readonly aliases?: Aliases;
  /**
   * The canonical prop this one is another name for, set on the alias props
   * `withEventAliases` adds. Props resolution folds the pair onto one value with
   * this marker.
   */
  readonly aliasOf?: CanonicalEventName;
  /**
   * Declares the names this prop used to have, before the DOM-idiomatic name
   * became canonical: `onClick: prop.fn<Handler>().aliasedAs("onPress")`.
   *
   * The names must be this prop's aliases in ./event-names; `defineComponent`
   * checks that when it builds the schema and throws when a pair is not declared
   * there.
   */
  aliasedAs<const Names extends readonly string[]>(...names: Names): PropSpec<Value, Names>;
}

/** Builds a prop spec, so every builder gets `aliasedAs` without repeating it. */
function propSpec<Value, Aliases extends readonly string[] = readonly string[]>(
  base: { kind: PropSpec<Value>["kind"]; default: Value | undefined; choices?: readonly string[] },
  aliases?: Aliases,
): PropSpec<Value, Aliases> {
  return {
    ...base,
    ...(aliases === undefined ? {} : { aliases }),
    aliasedAs<const Names extends readonly string[]>(...names: Names): PropSpec<Value, Names> {
      return propSpec<Value, Names>(base, names);
    },
  };
}

/**
 * Prop builders. Each returns the runtime descriptor and the TypeScript type
 * as one fact, so a component's props type is never written twice.
 */
export const prop = {
  boolean(defaultsTo = false): PropSpec<boolean> {
    return propSpec({ kind: "boolean", default: defaultsTo });
  },
  text(defaultsTo = ""): PropSpec<string> {
    return propSpec({ kind: "text", default: defaultsTo });
  },
  number(defaultsTo = 0): PropSpec<number> {
    return propSpec({ kind: "number", default: defaultsTo });
  },
  /** A closed set of strings; the type is the union of the values. */
  choice<const Values extends readonly string[]>(
    values: Values,
    defaultsTo: Values[number],
  ): PropSpec<Values[number]> {
    return propSpec({ kind: "choice", default: defaultsTo, choices: values });
  },
  /** An optional host function; `aliasedAs` adds the names it used to answer to. */
  fn<F extends (...args: never[]) => unknown>(): PropSpec<F | undefined> {
    return propSpec({ kind: "fn", default: undefined });
  },
  list<Item>(defaultsTo: readonly Item[] = []): PropSpec<readonly Item[]> {
    return propSpec({ kind: "list", default: defaultsTo });
  },
  /** Opaque host data the component only passes along. */
  data<T = unknown>(defaultsTo?: T): PropSpec<T | undefined> {
    return propSpec({ kind: "data", default: defaultsTo });
  },
};

type Schema = Record<string, PropSpec<unknown, readonly string[]>>;

type ValueOf<Spec> = Spec extends PropSpec<infer Value, infer _Aliases> ? Value : never;

/**
 * The alias names a prop declaration lists; `never` when it lists none.
 *
 * A declaration that never called `aliasedAs` carries the widened
 * `readonly string[]`, which would turn the props type into an index signature;
 * `string extends Alias` recognises that case, so only literal lists count.
 */
type AliasNamesOf<Spec> =
  Spec extends { readonly aliases?: readonly (infer Alias extends string)[] }
    ? string extends Alias
      ? never
      : Alias
    : never;

/** The alias props the declared props of a schema bring with them. */
type AliasPropsOf<Schema_ extends Schema> = {
  [K in keyof Schema_ & string as AliasNamesOf<Schema_[K]>]?: ValueOf<Schema_[K]>;
};

/** The same, for the props a component reads: every name is present. */
type ResolvedAliasPropsOf<Schema_ extends Schema> = {
  [K in keyof Schema_ & string as AliasNamesOf<Schema_[K]>]-?: ValueOf<Schema_[K]>;
};

/** The schema a factory publishes: what the definition declared, plus the alias
 * props those declarations list. */
export type ExpandedSchema<Schema_ extends Schema> = Schema_ & {
  [K in keyof Schema_ & string as AliasNamesOf<Schema_[K]>]: Schema_[K];
};

/** The props a host passes: every one optional, both names of an event included. */
export type PropsOf<Schema_ extends Schema> = {
  [K in keyof Schema_]?: ValueOf<Schema_[K]>;
} & AliasPropsOf<Schema_>;

/** The props the component sees: defaults applied, so every one is present, and
 * an alias carries the same value as its canonical prop. */
export type ResolvedProps<Schema_ extends Schema> = {
  [K in keyof Schema_]-?: ValueOf<Schema_[K]>;
} & ResolvedAliasPropsOf<Schema_>;

/**
 * Adds the alias props a schema's event declarations name.
 *
 * A component writes the DOM-idiomatic prop once and lists the name it used to
 * have — `onClick: prop.fn<Handler>().aliasedAs("onPress")` — and this turns that
 * list into real props, each carrying the canonical prop's value type and a
 * marker pointing back at it. The alias sits directly after its canonical prop,
 * so a props table reads as a pair rather than as two unrelated props.
 *
 * The aliases are checked against ./event-names, which owns which names are
 * aliases of what: a pair that is not declared there throws at definition time
 * rather than producing a prop that quietly never fires.
 *
 * `defineComponent` applies this, so a component never calls it; it is exported
 * for a host that builds a schema by hand and wants the same shape.
 */
export function withEventAliases<Schema_ extends Schema>(
  schema: Schema_,
  component = "component",
): ExpandedSchema<Schema_> {
  const out: Record<string, PropSpec<unknown, readonly string[]>> = {};
  for (const [name, spec] of Object.entries(schema)) {
    out[name] = spec;
    for (const alias of spec.aliases ?? []) {
      const canonical = canonicalEventName(alias);
      if (canonical !== name) {
        const because =
          canonical === undefined
            ? "it is not an alias in event-names"
            : `it is an alias of "${canonical}"`;
        throw new Error(`${component}: "${alias}" cannot be an alias of "${name}" — ${because}.`);
      }
      if (Object.prototype.hasOwnProperty.call(out, alias)) {
        throw new Error(
          `${component}: "${alias}" is declared twice — ` +
            `once as a prop and once as an alias of "${name}".`,
        );
      }
      out[alias] = { ...spec, aliasOf: canonical };
    }
  }
  return out as ExpandedSchema<Schema_>;
}

function resolveProps<Schema_ extends Schema>(
  schema: ExpandedSchema<Schema_>,
  given: PropsOf<Schema_>,
): ResolvedProps<Schema_> {
  const givenProps = given as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, spec] of Object.entries(schema)) {
    const value = givenProps[key];
    out[key] = value === undefined ? spec.default : value;
  }
  // An alias and its canonical prop are one callback under two names: the
  // canonical name wins when the host passed both, and every name in the group
  // then holds the same function, so the component may read either and a gesture
  // is reported once. Grouped rather than folded per entry because one canonical
  // prop may list more than one old name, and the one that was passed is not
  // necessarily the first.
  const aliasGroups = new Map<string, string[]>();
  for (const [key, spec] of Object.entries(schema)) {
    const canonical = spec.aliasOf;
    if (canonical === undefined) {
      continue;
    }
    const group = aliasGroups.get(canonical);
    if (group === undefined) {
      aliasGroups.set(canonical, [key]);
    } else {
      group.push(key);
    }
  }
  for (const [canonical, aliases] of aliasGroups) {
    let value = out[canonical];
    if (value === undefined) {
      for (const alias of aliases) {
        if (out[alias] !== undefined) {
          value = out[alias];
          break;
        }
      }
    }
    out[canonical] = value;
    for (const alias of aliases) {
      out[alias] = value;
    }
  }
  return out as ResolvedProps<Schema_>;
}

/** One machine, exposed as signals so a view can read it. */
export interface MachineHandle<
  States extends StateName,
  Context,
  Events extends object,
> {
  readonly machine: Machine<States, Context, Events>;
  /** The current state name. */
  readonly state: ReadonlySignal<States>;
  /** The current context. */
  readonly context: ReadonlySignal<Context>;
  send: Send<Events>;
  matches(...states: States[]): boolean;
  /** Internal: how the runtime disposes the machine with the instance. */
  readonly [DISPOSE]: () => void;
}

/** Creates a machine and mirrors it into signals the view can read. The
 * machine stays the source of truth; the signals are only the subscription
 * mechanism, flushed together per transition. */
function makeMachine<States extends StateName, Context, Events extends object>(
  spec: MachineSpec<States, Context, Events>,
): MachineHandle<States, Context, Events> {
  const machine = createMachine(spec);
  const state = atom(machine.state());
  const machineContext = atom(machine.context());
  const stop = machine.subscribe(() => {
    batch(() => {
      state.set(machine.state());
      machineContext.set(machine.context());
    });
  });
  return {
    machine,
    state,
    context: machineContext,
    send: machine.send,
    matches: (...states) => machine.matches(...states),
    [DISPOSE]: () => {
      stop();
      machine.dispose();
    },
  } as MachineHandle<States, Context, Events>;
}

/** Where a machine handle parks its disposal, so setup does not have to. */
const DISPOSE = Symbol("ui-kit.machine.dispose");

export interface SetupContext<Schema_ extends Schema> {
  /** Props with defaults applied. */
  readonly props: ReadonlySignal<ResolvedProps<Schema_>>;
  /** Everything created here is disposed with the instance, in reverse order. */
  readonly scope: Scope;
  /** Creates the component's interaction machine and exposes it as signals. */
  machine<States extends StateName, Context, Events extends object>(
    spec: MachineSpec<States, Context, Events>,
  ): MachineHandle<States, Context, Events>;
  /** A signal owned by the instance. */
  signal<T>(initial: T): Atom<T>;
}

/** Host content slots: the elements a component rendered for the host to fill,
 * keyed by the name the component gave the slot. Two names are core's own and
 * mean the same thing in every component that offers them:
 *
 * - `content` - the whole content region, the adapter's target (`contentSlot`).
 * - `panel` - the panel body, where a host composes the panel's parts
 *   (`panelSlot`). Only overlays have a panel, and only the ones whose body is a
 *   composition seam offer it.
 *
 * Any other name is a component's private convention. */
export type Slots = Record<string, HTMLElement | undefined>;

export interface SetupResult<Api> {
  /** Pure: the element tree for the current state. */
  view(): Description;
  /** The imperative surface adapters expose. */
  api?: Api;
  /**
   * Elements the view rendered for host content, keyed by slot name.
   *
   * A slot is the component's answer to "a description tree cannot hold a host's
   * own nodes": it renders a plain element marked `data-slot` and records it
   * here, and the adapter decides what to put inside. Core never learns what a
   * React node or a light-DOM child is, which is what keeps the layer
   * host-agnostic.
   */
  slots?: Slots;
  /** Runs once the root element exists; return a cleanup. */
  mount?(element: HTMLElement): Cleanup | void;
  /**
   * Semantic undo for the agent: the component's value as the snapshot
   * reports it, and its own path back to a previous one. Absent means the
   * journal's gesture symmetry is all the undo there is.
   */
  agent?: AgentContract;
}

// A slot's ref is cached per slots map, so the ref function keeps its identity
// across renders. render.ts only calls a ref again when the function changed
// (or the element is replaced), so a stable ref means the recorded element is
// written once and a host's portal target never churns.
const slotRefs = new WeakMap<Slots, Map<string, (element: Element | null) => void>>();

function refFor(slots: Slots, name: string): (element: Element | null) => void {
  let refs = slotRefs.get(slots);
  if (refs === undefined) {
    refs = new Map();
    slotRefs.set(slots, refs);
  }
  let ref = refs.get(name);
  if (ref === undefined) {
    ref = (element) => {
      slots[name] = element instanceof HTMLElement ? element : undefined;
    };
    refs.set(name, ref);
  }
  return ref;
}

/**
 * Renders the element a host fills through `instance.slots[name]`.
 *
 * The component owns the slot's element and its `data-slot` hook, nothing
 * inside it: the adapter portals or adopts the host's nodes there. Components
 * that offer a slot should keep it as the **first** child of the element they
 * put it in, so its DOM node survives every patch and a portal target stays
 * valid; description children and the component's own chrome follow it.
 */
export function contentSlot(slots: Slots, name: string, tag = "span"): Description {
  return {
    tag,
    attrs: { "data-slot": name },
    ref: refFor(slots, name),
  };
}

/** The slot name a panel body is always recorded under. */
export const PANEL_SLOT = "panel";

/**
 * Renders the element a panel exposes for the host's own parts, recorded on
 * `instance.slots.panel`.
 *
 * Why a second slot kind rather than another `contentSlot` name: the content
 * slot is the adapter's target and takes the host's *whole* content, so an
 * adapter that fills it replaces or precedes what is there. A panel's body is a
 * different thing - the reference composes a panel out of sibling parts
 * (`<ColorPickerArea/><ColorPickerSlider/><ColorPickerSwatches/>`) and the
 * component's generated content (presets, a calendar, a list) still has to
 * render beside them. That seam is this slot: it sits in the panel body, it is
 * empty until a host fills it, and it never stands in for content the component
 * renders itself.
 *
 * The slot element owns no box (`display: contents`). A panel body is usually a
 * flex or grid with a gap, so a wrapper that generated a box would add a gap
 * when the slot is empty and would nest the host's parts inside a box instead of
 * letting them lay out as the panel's children - which is exactly what the
 * reference gets by writing the parts as the panel's children. The element stays
 * a real element so the host has one stable node to fill.
 *
 * `key` is for a panel whose own children appear and disappear (a closed
 * popover renders the slot alone, an open one renders host content after it).
 * The patch only reuses an element across a length change when it can match the
 * child by key; without one, the slot's element would be reused for a sibling
 * and the host's nodes would be detached with it.
 */
export function panelSlot(slots: Slots, tag = "div", key?: string): Description {
  const description: Description = {
    tag,
    attrs: { "data-slot": "panel-content", style: "display: contents" },
    ref: refFor(slots, PANEL_SLOT),
  };
  if (key !== undefined) {
    description.key = key;
  }
  return description;
}

/**
 * Records a part the component already renders as the node a named slot prop
 * fills, and returns it unchanged otherwise.
 *
 * Why this is not another `contentSlot`. A content slot is an element the
 * component inserts for the host and never puts content of its own in. A named
 * slot is a part the component renders for its own description children - a
 * card's action row, an item's trailing region, an image's fallback - and the
 * element exists because the host passed children for it. The description stays
 * exactly as the component wrote it (same tag, same attributes, no wrapper
 * element, so layout and the stylesheet are untouched); the ref is the only
 * addition, and it is what puts the element on `instance.slots[<prop>]`.
 *
 * An adapter that owns React nodes reads that element and mounts them inside it
 * instead of asking the description channel to convert them; a host that fills
 * the slot by light DOM does the same. Core never learns which, and the
 * description children the element already holds keep working - a host whose
 * adapter does not know about slots sees exactly what it saw before, because a
 * ref changes no markup.
 *
 * The name is the schema prop it serves: a card's `action` is slots.action, and
 * an adapter that portals into a slot reads `instance.slots.action`.
 */
export function propSlot(slots: Slots, name: string, description: Description): Description {
  return { ...description, ref: refFor(slots, name) };
}

export interface ComponentInstance<Schema_ extends Schema, Api> {
  /** The rendered root. Adapters insert it; its identity is stable unless the
   * view changes the root tag (which is an error, not a rename). */
  readonly element: HTMLElement;
  readonly api: Api;
  /**
   * The elements the component rendered for host content, or `undefined` when it
   * offers no slot. Filled by the first patch, so an adapter can read it as soon
   * as the factory returns.
   */
  readonly slots: Slots | undefined;
  /** Replaces props; defaults refill anything left out. */
  update(next: PropsOf<Schema_>): void;
  /** The props currently in effect. */
  props(): ResolvedProps<Schema_>;
  /** Removes listeners, effects and DOM. Idempotent. */
  dispose(): void;
}

export interface ComponentDefinition<
  Schema_ extends Schema,
  Result extends SetupResult<unknown>,
> {
  name: string;
  props: Schema_;
  setup(context: SetupContext<Schema_>): Result;
}

/**
 * One component's description, produced without a DOM.
 *
 * This is the server half of `create`: it runs `setup` and calls `view()` once,
 * so a host can serialise the result (`toMarkup`) or map it to its own renderer
 * (the React adapter does). Nothing mounts, no listener attaches, no element is
 * created — which is exactly why it can run where there is no document.
 *
 * The state is the initial state: a machine is in its `initial`, the signals hold
 * their seeds, and an effect that would have moved them has not run. That is the
 * same first paint a browser gets, so a server render and a hydrate agree on the
 * markup — props and `idSeed` being equal.
 *
 * The description is also a **pure function of those inputs**: the pass opens its
 * own id sequence (see ./id), so an id it generates is the same whatever else
 * was described before it. Two descriptions in one document stay distinct when
 * the adapter seeds the pass, which is what an adapter that knows an instance's
 * place in the tree (React's `useId`) passes.
 */
export interface Described<Api> {
  readonly description: Description;
  readonly slots: Slots | undefined;
  readonly api: Api;
  /** Releases the signals and machines this pass created. The description stays
   * valid: it is plain data by then. */
  dispose(): void;
}

type ApiOf<Result> = Result extends SetupResult<infer Api> ? Api : never;

/** Runs `run` inside `sequence`, or outside any sequence when there is none (an
 * instance keeping its ids in the document's own counter). */
function inIdSequence<Value>(sequence: IdSequence | undefined, run: () => Value): Value {
  return sequence === undefined ? run() : withIdSequence(sequence, run);
}

/**
 * Defines a component. The result is a factory: each call makes an independent
 * instance with its own props, signals, machine and DOM.
 */
export function defineComponent<
  Schema_ extends Schema,
  Result extends SetupResult<unknown>,
>(definition: ComponentDefinition<Schema_, Result>) {
  type Api = ApiOf<Result>;
  // The canonical event names the definition declares bring their aliases with
  // them, from the one table in ./event-names. Everything below — resolution, the
  // props a factory publishes, the types a host sees — reads this schema.
  const schema = withEventAliases(definition.props, definition.name);

  /**
   * One description, without a document.
   *
   * `options.idSeed` is the adapter's answer to "which instance is this, and
   * where does it sit in the document": every id this pass generates is built
   * from it. Without one the pass still gets its own counter, so the ids it
   * generates depend on the props alone — two descriptions of the same tree give
   * the same ids in whatever order they are made, which is what a server render
   * and the hydration pass that follows it need.
   */
  function describeWith(
    given: PropsOf<Schema_> = {},
    options: IdOptions = {},
  ): Described<Api> {
    const scope = createScope();
    const propsAtom = atom(resolveProps(schema, given));

    const context: SetupContext<Schema_> = {
      props: propsAtom,
      scope,
      signal: atom,
      machine(spec) {
        const handle = makeMachine(spec);
        scope.add(handle[DISPOSE]);
        return handle;
      },
    };

    const ids = createIdSequence(options.idSeed);
    const { result, description } = inIdSequence(ids, () => {
      const result = definition.setup(context);
      return { result, description: untrack(() => result.view()) };
    });
    let disposed = false;
    return {
      description,
      slots: result.slots,
      api: result.api as Api,
      dispose() {
        if (disposed) {
          return;
        }
        disposed = true;
        scope.dispose();
      },
    };
  }

  /**
   * One live instance, in a document.
   *
   * `options.idSeed` works as it does for `describe`: with a seed the instance
   * generates exactly the ids the description made from the same seed did, which
   * is what lets a server's markup survive hydration unchanged. Without one the
   * instance keeps its ids in the document's own sequence, so two components
   * mounted by hand still get distinct ids; such a host has no server render to
   * agree with, and passes `id` for the ids it pins.
   */
  function create(
    given: PropsOf<Schema_> = {},
    options: IdOptions = {},
  ): ComponentInstance<Schema_, Api> {
    const scope = createScope();
    const propsAtom = atom(resolveProps(schema, given));

    const context: SetupContext<Schema_> = {
      props: propsAtom,
      scope,
      signal: atom,
      machine(spec) {
        const handle = makeMachine(spec);
        scope.add(handle[DISPOSE]);
        return handle;
      },
    };

    const ids = options.idSeed === undefined ? undefined : createIdSequence(options.idSeed);
    const pass = <Value>(run: () => Value): Value => inIdSequence(ids, run);
    const first = pass(() => {
      const result = definition.setup(context);
      return { result, description: untrack(() => result.view()) };
    });
    const result = first.result;
    let description = first.description;
    const element = createDom(description);
    let disposed = false;

    scope.effect(() => {
      // A view run after the first one (a panel that opens later) allocates from
      // the same sequence, so an id it needs is the instance's, not the
      // document's.
      const next = pass(() => result.view());
      if (next === description) {
        return;
      }
      if (next.tag.toLowerCase() !== description.tag.toLowerCase()) {
        throw new Error(
          `${definition.name}: view() changed its root tag from "${description.tag}" to "${next.tag}". Keep one root tag and render a different child instead.`,
        );
      }
      updateDom(element, description, next);
      description = next;
    });

    const mounted = result.mount?.(element);
    if (typeof mounted === "function") {
      scope.add(mounted);
    }

    // The agent layer reads this to tell a kit component from host markup and to
    // list the api methods a model may call.
    registerAgentComponent(element, {
      component: definition.name,
      api: (result.api ?? {}) as Record<string, unknown>,
      ...(result.agent === undefined ? {} : { agent: result.agent }),
    });

    return {
      element,
      api: result.api as Api,
      slots: result.slots,
      props: () => propsAtom.peek(),
      update(next) {
        if (disposed) {
          return;
        }
        propsAtom.set(resolveProps(schema, next));
      },
      dispose() {
        if (disposed) {
          return;
        }
        disposed = true;
        unregisterAgentComponent(element);
        scope.dispose();
      },
    };
  }

  // `name` on a function is read-only, so it takes defineProperty; adapters
  // and diagnostics read it from the factory.
  Object.defineProperty(create, "name", { value: definition.name });
  // `props` is the expanded schema: a host or an adapter reading it sees the
  // alias props too, marked with the canonical prop they fold onto.
  return Object.assign(create, { props: schema, describe: describeWith });
}
