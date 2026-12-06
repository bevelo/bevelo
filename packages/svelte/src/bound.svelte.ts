// A bindable prop over a primitive whose controlled mode only reports: a
// controlled select, combobox or menu hands every change to the host and skips
// its own follow-up work (restoring the field's label, seeding the active row).
// Feeding a binding's echo back as the controlled option would switch every
// host into that mode. The machine keeps the value while the binding only
// echoes what it reported; the first value the host sets on its own makes the
// option controlled from then on.
//
// Internal: not exported from any public subpath.

export interface Bound<T> {
  /** The controlled option to pass for the binding's current value. */
  option(bound: T | undefined): T | undefined;
  /** Records a value the machine reported and the binding received. */
  reported(next: T | undefined): void;
  /** Whether the host has set a value of its own, making the option controlled. */
  readonly hostOwned: boolean;
}

/**
 * One level of structural equality. A bindable prop written with an object or
 * array reads back as Svelte's state proxy of it, a different identity holding
 * the same entries (a date's fields, a selection's ids).
 */
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) =>
    Object.is((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
  );
}

/** `echo` is the value the machine starts from, as far as the binding is concerned. */
export function bound<T>(echo: T | undefined): Bound<T> {
  let last = $state.raw<T | undefined>(echo);
  let host = false;
  return {
    option(value) {
      if (!host && !same(value, last)) host = true;
      return host ? value : undefined;
    },
    reported(next) {
      last = next;
    },
    get hostOwned() {
      return host;
    },
  };
}

/**
 * Forwards a machine report to the host callback first, and applies `commit(next)`
 * only when the trailing `ChangeDetails` (if present) was not canceled.
 */
export function forwardCancelable<T, Rest extends unknown[]>(
  report: ((value: T, ...rest: Rest) => void) | undefined,
  commit: (value: T) => void,
): (value: T, ...rest: Rest) => void {
  return (next, ...rest) => {
    report?.(next, ...rest);
    const details = rest[0] as { readonly canceled?: boolean } | undefined;
    if (details?.canceled !== true) commit(next);
  };
}
