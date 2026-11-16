// Proof that a component renders where there is no DOM, clock or randomness.
//
// "Components own their DOM" is the claim that breaks first on a host that
// server-renders, and it breaks in a way no ordinary test sees: a `document`
// read inside `view()` passes every jsdom test in the repo and throws in
// production. So this check does not look at the code — it takes the DOM, the
// clock and the random number generator away, renders, and reports what the
// component reached for.
//
// It traps the globals rather than inspecting the source because a component can
// reach the DOM through a helper three modules down, and because a trap tests the
// real path: `describe()` is exactly what the React adapter runs on a server pass.
//
// @stable — follows semver.

import type { ComponentInstance, Described, PropsOf, PropSpec } from "@ui-kit/core";
import { toMarkup } from "@ui-kit/core";

type Schema = Record<string, PropSpec<unknown, readonly string[]>>;

/** What a component factory has to offer for a server check. */
export interface ServerCheckable<Schema_ extends Schema, Api> {
  (props?: PropsOf<Schema_>): ComponentInstance<Schema_, Api>;
  readonly name: string;
  readonly props: Schema_;
  describe(props?: PropsOf<Schema_>): Described<Api>;
}

export interface ServerReport {
  /** The component's markup, as a server would send it. */
  readonly markup: string;
  /** Markup of a second, untrapped render, with generated ids normalised. Two
   * renders that disagree mean the output depends on a counter or on the order
   * other components happened to mount in. */
  readonly stable: boolean;
}

interface Trapped {
  readonly touched: string[];
}

/**
 * Renders one component with no DOM, no clock and no randomness.
 *
 * Throws with the global that was reached for, so the failure names the culprit
 * instead of surfacing as a stack trace from an unrelated line.
 */
export function checkServer<Schema_ extends Schema, Api>(
  definition: ServerCheckable<Schema_, Api>,
  props: PropsOf<Schema_> = {},
): ServerReport {
  const touched: string[] = [];
  const target = globalThis as Record<string, unknown>;
  const restored: [string, PropertyDescriptor | undefined][] = [];
  const trap = (name: string, value: unknown): void => {
    restored.push([name, Object.getOwnPropertyDescriptor(target, name)]);
    Object.defineProperty(target, name, {
      configurable: true,
      get() {
        touched.push(name);
        return value;
      },
      set(next) {
        Object.defineProperty(target, name, { configurable: true, writable: true, value: next });
      },
    });
  };
  const refuse = (name: string): never => {
    touched.push(name);
    throw new Error(`${definition.name} read ${name} while rendering for a server`);
  };

  // Everything a component has no business touching during a server pass. A
  // throwing getter is the clearest signal: the stack points at the component.
  for (const name of [
    "document",
    "window",
    "requestAnimationFrame",
    "cancelAnimationFrame",
    "getComputedStyle",
    "ResizeObserver",
    "IntersectionObserver",
    "MutationObserver",
    "localStorage",
    "sessionStorage",
  ]) {
    restored.push([name, Object.getOwnPropertyDescriptor(target, name)]);
    Object.defineProperty(target, name, {
      configurable: true,
      get() {
        refuse(name);
      },
      set(next) {
        Object.defineProperty(target, name, { configurable: true, writable: true, value: next });
      },
    });
  }
  const now = Date.now;
  const random = Math.random;
  Date.now = () => {
    touched.push("Date.now");
    throw new Error(`${definition.name} read Date.now while rendering for a server`);
  };
  Math.random = () => {
    touched.push("Math.random");
    throw new Error(`${definition.name} read Math.random while rendering for a server`);
  };

  let markup = "";
  try {
    const pass = definition.describe(props);
    try {
      markup = toMarkup(pass.description);
    } finally {
      pass.dispose();
    }
  } finally {
    Date.now = now;
    Math.random = random;
    for (const [name, descriptor] of restored) {
      if (descriptor === undefined) {
        delete target[name];
      } else {
        Object.defineProperty(target, name, descriptor);
      }
    }
  }

  // Determinism, checked outside the trap: the same props must produce the same
  // markup, with counter-generated ids normalised (a host passes `id` when two
  // renders have to agree exactly).
  const again = toMarkup(definition.describe(props).description);
  const normalise = (html: string): string => html.replace(/ui-kit-[a-z-]+-\d+/gu, "id");
  return { markup, stable: normalise(markup) === normalise(again) };
}
