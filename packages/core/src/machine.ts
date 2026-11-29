// Interaction machines: an interaction is an explicit graph of states and
// events, and the graph is the specification.
//
// - A state accepts only the events it declares. Anything else is refused,
//   which is what makes "you cannot submit while closed" a fact rather than a
//   convention.
// - A guard sees the context as it is and the event as it arrived; it decides
//   whether the transition happens, so it cannot read what the transition would
//   assign.
// - assign replaces the context; an undefined return keeps it.
// - exit runs on the state being left, enter on the one being entered, effect
//   after the state committed — effects are where async work and DOM calls go.
// - An event sent from inside a transition is queued and handled after it, so a
//   machine never re-enters itself mid-commit.
//
// Nothing here touches the DOM or knows what a component is, so a whole
// interaction can be tested by sending events.
//
// @stable — follows semver.

export type StateName = string;

/** Sends an event to the machine; queued. */
export type Send<Events extends object> = <K extends keyof Events & string>(
  type: K,
  event: Events[K],
) => boolean;

export interface Transition<
  States extends StateName,
  Context,
  Events extends object,
  Type extends keyof Events & string = keyof Events & string,
> {
  /** The state this transition lands in. */
  to: States;
  /** Decides whether this transition happens at all. */
  guard?: (context: Context, event: Events[Type]) => boolean;
  /** Replaces the context. Returning undefined keeps the current one. */
  assign?: (context: Context, event: Events[Type]) => Context | undefined;
  /** Side effects, after the state committed. */
  effect?: (context: Context, event: Events[Type], send: Send<Events>) => void;
}

export type TransitionList<
  States extends StateName,
  Context,
  Events extends object,
  Type extends keyof Events & string,
> =
  | Transition<States, Context, Events, Type>
  | readonly Transition<States, Context, Events, Type>[];

export interface StateSpec<
  States extends StateName,
  Context,
  Events extends object,
> {
  on?: { [K in keyof Events]?: TransitionList<States, Context, Events, K & string> };
  /** Runs when this state is entered. */
  enter?: (context: Context, from: States | undefined) => void;
  /** Runs when this state is left. */
  exit?: (context: Context, to: States) => void;
}

export interface MachineSpec<
  States extends StateName,
  Context,
  Events extends object,
> {
  initial: States;
  /** Builds the starting context; called once. */
  create: () => Context;
  states: { [K in States]: StateSpec<States, Context, Events> };
}

export interface Machine<
  States extends StateName,
  Context,
  Events extends object,
> {
  /** The current state. */
  state(): States;
  /** The current context. */
  context(): Context;
  /** Sends an event; returns whether any transition happened. */
  send: Send<Events>;
  /** Whether the machine is in one of these states. */
  matches(...states: States[]): boolean;
  /** Event names the current state declares; guards are not evaluated. */
  allowed(): (keyof Events & string)[];
  /** Notified after every transition. */
  subscribe(listener: () => void): () => void;
  /** Stops accepting events. Idempotent. */
  dispose(): void;
}

export interface MachineOptions<
  States extends StateName,
  // Positional arity only: the spec carries the context type, the options never read it.
  _Context,
  Events extends object,
> {
  /** Called when an event arrives that the current state does not declare. */
  onUnhandled?: (state: States, type: keyof Events & string) => void;
}

type Queued<Events extends object> = {
  [K in keyof Events]: { type: K & string; event: Events[K] };
}[keyof Events];

function toList<
  States extends StateName,
  Context,
  Events extends object,
  Type extends keyof Events & string,
>(
  transitions: TransitionList<States, Context, Events, Type>,
): readonly Transition<States, Context, Events, Type>[] {
  return Array.isArray(transitions)
    ? (transitions as readonly Transition<States, Context, Events, Type>[])
    : [transitions as Transition<States, Context, Events, Type>];
}

/** Creates a machine. */
export function createMachine<
  States extends StateName,
  Context,
  Events extends object,
>(
  spec: MachineSpec<States, Context, Events>,
  options: MachineOptions<States, Context, Events> = {},
): Machine<States, Context, Events> {
  let state: States = spec.initial;
  let context: Context = spec.create();
  let disposed = false;
  let processing = false;
  const listeners = new Set<() => void>();
  const queue: Queued<Events>[] = [];

  function notify(): void {
    for (const listener of listeners) {
      listener();
    }
  }

  function process<K extends keyof Events & string>(type: K, event: Events[K]): boolean {
    if (disposed) {
      return false;
    }
    const stateSpec = spec.states[state] as StateSpec<States, Context, Events>;
    const declared = stateSpec.on?.[type];
    if (declared === undefined) {
      options.onUnhandled?.(state, type);
      return false;
    }
    for (const transition of toList(declared)) {
      if (transition.guard && !transition.guard(context, event)) {
        continue;
      }
      const from = state;
      const to = transition.to;
      stateSpec.exit?.(context, to);
      const assigned = transition.assign?.(context, event);
      if (assigned !== undefined) {
        context = assigned;
      }
      state = to;
      (spec.states[to] as StateSpec<States, Context, Events>).enter?.(context, from);
      transition.effect?.(context, event, send);
      notify();
      return true;
    }
    return false;
  }

  function drain(): boolean {
    if (processing) {
      return false;
    }
    processing = true;
    let changed = false;
    try {
      while (queue.length > 0) {
        const next = queue.shift();
        if (next) {
          const applied = process(
            next.type as keyof Events & string,
            next.event as Events[keyof Events & string],
          );
          changed = changed || applied;
        }
      }
    } finally {
      processing = false;
    }
    return changed;
  }

  function send<K extends keyof Events & string>(type: K, event: Events[K]): boolean {
    if (disposed) {
      return false;
    }
    queue.push({ type, event } as Queued<Events>);
    return drain();
  }

  return {
    state: () => state,
    context: () => context,
    send,
    matches: (...states: States[]) => states.includes(state),
    allowed() {
      return Object.keys((spec.states[state] as StateSpec<States, Context, Events>).on ?? {}) as (
        | (keyof Events & string)
      )[];
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      listeners.clear();
      queue.length = 0;
    },
  };
}
