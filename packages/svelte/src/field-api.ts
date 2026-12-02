// The api a text field hands its host: the primitive's verbs, a `clear` that
// puts focus back in the field the way the clear button does, and `focus`,
// which needs the control element the wrapper renders.
//
// Internal: not exported from any public subpath.

/** The primitive's api plus `focus`, with `clear` refocusing the control. */
export function fieldApi<Api extends { clear(): void }>(
  api: Api,
  control: () => HTMLElement | null | undefined,
): Api & { focus(): void } {
  return {
    ...api,
    clear: () => {
      api.clear();
      control()?.focus();
    },
    focus: () => control()?.focus(),
  };
}
