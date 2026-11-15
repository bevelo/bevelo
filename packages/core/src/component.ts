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

import type { Cleanup } from "./signal";
import { atom, batch, createScope, untrack } from "./signal";
import type { Atom, ReadonlySignal, Scope } from "./signal";
import type { Description } from "./render";
import { create as createDom, update as updateDom } from "./render";
import type { Machine, MachineSpec, Send, StateName } from "./machine";
import { createMachine } from "./machine";
import { registerAgentComponent, unregisterAgentComponent } from "./agent";

/** A prop declaration. The phantom field carries the value type. */
export interface PropSpec<Value> {
  readonly kind: "boolean" | "text" | "number" | "choice" | "fn" | "list" | "data";
  readonly default: Value | undefined;
  readonly choices?: readonly string[];
}

/**
 * Prop builders. Each returns the runtime descriptor and the TypeScript type
 * as one fact, so a component's props type is never written twice.
 */
export const prop = {
  boolean(defaultsTo = false): PropSpec<boolean> {
    return { kind: "boolean", default: defaultsTo };
  },
  text(defaultsTo = ""): PropSpec<string> {
    return { kind: "text", default: defaultsTo };
  },
  number(defaultsTo = 0): PropSpec<number> {
    return { kind: "number", default: defaultsTo };
  },
  /** A closed set of strings; the type is the union of the values. */
  choice<const Values extends readonly string[]>(
    values: Values,
    defaultsTo: Values[number],
  ): PropSpec<Values[number]> {
    return { kind: "choice", default: defaultsTo, choices: values };
  },
  /** An optional host function. */
  fn<F extends (...args: never[]) => unknown>(): PropSpec<F | undefined> {
    return { kind: "fn", default: undefined };
  },
  list<Item>(defaultsTo: readonly Item[] = []): PropSpec<readonly Item[]> {
    return { kind: "list", default: defaultsTo };
  },
  /** Opaque host data the component only passes along. */
  data<T = unknown>(defaultsTo?: T): PropSpec<T | undefined> {
    return { kind: "data", default: defaultsTo };
  },
};

type Schema = Record<string, PropSpec<unknown>>;

type ValueOf<Spec> = Spec extends PropSpec<infer Value> ? Value : never;

/** The props a host passes: every one optional. */
export type PropsOf<Schema_ extends Schema> = {
  [K in keyof Schema_]?: ValueOf<Schema_[K]>;
};

/** The props the component sees: defaults applied, so every one is present. */
export type ResolvedProps<Schema_ extends Schema> = {
  [K in keyof Schema_]-?: ValueOf<Schema_[K]>;
};

function resolveProps<Schema_ extends Schema>(
  schema: Schema_,
  given: PropsOf<Schema_>,
): ResolvedProps<Schema_> {
  const out: Record<string, unknown> = {};
  for (const [key, spec] of Object.entries(schema)) {
    const value = (given as Record<string, unknown>)[key];
    out[key] = value === undefined ? spec.default : value;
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
 * keyed by the name the component gave the slot. */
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
 * markup — provided the props agree and every id that a component generates is
 * passed in (ids come from a counter, and a server and a client allocate
 * different numbers).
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

/**
 * Defines a component. The result is a factory: each call makes an independent
 * instance with its own props, signals, machine and DOM.
 */
export function defineComponent<
  Schema_ extends Schema,
  Result extends SetupResult<unknown>,
>(definition: ComponentDefinition<Schema_, Result>) {
  type Api = ApiOf<Result>;

  function describeWith(given: PropsOf<Schema_> = {}): Described<Api> {
    const scope = createScope();
    const propsAtom = atom(resolveProps(definition.props, given));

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

    const result = definition.setup(context);
    const description = untrack(() => result.view());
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

  function create(given: PropsOf<Schema_> = {}): ComponentInstance<Schema_, Api> {
    const scope = createScope();
    const propsAtom = atom(resolveProps(definition.props, given));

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

    const result = definition.setup(context);
    let description = untrack(() => result.view());
    const element = createDom(description);
    let disposed = false;

    scope.effect(() => {
      const next = result.view();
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
        propsAtom.set(resolveProps(definition.props, next));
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
  return Object.assign(create, { props: definition.props, describe: describeWith });
}
