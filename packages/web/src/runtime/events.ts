// Reports out: a prop callback becomes a DOM event.
//
// A component reports through the callbacks its schema declares (`onChange`,
// `onOpenChange`, `onClick`). A custom element has no props to pass a callback
// in, so the generated definition names the event each callback becomes and the
// adapter installs a stable reporter in its place: the component calls it as if
// it were the host's function, and the host hears a CustomEvent.
//
// Three decisions are worth naming.
//
// 1. **The name is namespaced.** `onChange` becomes `bevelo-change`, not `change`,
//    because the component's own inner control is inside the host: a native
//    `change` from the <input> the input component renders bubbles through the
//    same element, so a host listening for `change` would be called twice — once
//    by the browser and once by the kit — with different `detail` shapes. The
//    reference ships the unnamespaced form and solves the same collision by
//    making its events non-bubbling; a name that cannot collide is the cheaper
//    answer, and it makes an event log readable.
// 2. **The detail is what the call passed.** No argument is `null` (the
//    CustomEvent default), one argument is that value, and two or more are the
//    argument list: a component that hands a host two values has no way to fold
//    them into one, and dropping the second would be the adapter choosing the
//    payload. Deriving it from the arity a type declares was rejected — types are
//    erased, and an optional parameter makes a declared arity wrong at runtime.
// 3. **It does not bubble.** `composed` is true so a shadow host still hears it,
//    but an ancestor hears it only with `capture`. A dialog inside a dialog is
//    the case: the outer one must not take the inner one's change for its own.
//
// @experimental — the web distribution's shape may change in any minor release.

/** `onClick` -> `bevelo-click`, `onOpenChange` -> `bevelo-open-change`. */
export function eventNameFor(propName: string): string {
  const withoutOn = propName.startsWith("on") ? propName.slice(2) : propName;
  const kebab = withoutOn.replace(/([a-z0-9])([A-Z])/gu, "$1-$2").toLowerCase();
  return "bevelo-" + kebab;
}

/** The `detail` a report carries. */
export function detailOf(args: readonly unknown[]): unknown {
  if (args.length === 0) {
    return null;
  }
  if (args.length === 1) {
    return args[0];
  }
  return [...args];
}

/** Dispatches one report. The event is a report, not a request: not cancelable. */
export function reportEvent(element: HTMLElement, name: string, args: readonly unknown[]): void {
  element.dispatchEvent(
    new CustomEvent(name, {
      detail: detailOf(args),
      bubbles: false,
      cancelable: false,
      composed: true,
    }),
  );
}

/**
 * The stable function installed as a prop in place of the host's callback.
 *
 * Stable because a new identity per update would make the instance treat every
 * update as a changed prop and re-render for it. The host's callback is read
 * through `host` at call time, so replacing it later needs no new identity, and
 * the report still fires when the host's callback throws — the event is the
 * element's contract, not the callback's.
 */
export function createReporter(
  element: HTMLElement,
  name: string,
  host: () => unknown,
): (...args: unknown[]) => void {
  return (...args: unknown[]) => {
    try {
      const callback = host();
      if (typeof callback === "function") {
        (callback as (...values: unknown[]) => unknown)(...args);
      }
    } finally {
      reportEvent(element, name, args);
    }
  };
}
