// `usePreference` for Svelte: exposes a preference as `.current`. It holds the
// initial (server) value until the component mounts, then the stored value, so a
// control can both show and change it.
//
// @experimental — may change in any minor release.

import type { AttributePreference } from "@bevelo/core";

/**
 * Tracks a preference as `.current`: the initial value before mount, the stored
 * value from then on.
 * @experimental
 */
function usePreference<T extends string>(preference: AttributePreference<T>) {
  let state = $state.raw<T>(preference.initialValue);
  $effect(() => {
    // Subscribe first: subscribing loads the stored value, which `get()` then returns.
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
