// `usePreference` for a Svelte host: a preference's current value as `.current`,
// the server's until mounted and the saved one right after, for a control that
// reads and writes it.
//
// @experimental — the attribute preference is new; the shape may change.

import type { AttributePreference } from "@ui-kit/core";

/**
 * A preference's current value as `.current` — the server's until mounted, the
 * saved one right after.
 * @experimental
 */
function usePreference<T extends string>(preference: AttributePreference<T>) {
  let state = $state.raw<T>(preference.initialValue);
  $effect(() => {
    // Subscribing first reads back what was saved.
    const stop = preference.subscribe((value) => (state = value));
    state = preference.get();
    return stop;
  });
  return {
    /** The current value. */
    get current() {
      return state;
    },
  };
}

export { usePreference };
