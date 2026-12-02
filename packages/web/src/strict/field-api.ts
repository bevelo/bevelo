// The api a text field element hands its host: the primitive's verbs, a
// `clear` that puts focus back in the field the way the clear button does, and
// `focus`, which a custom element cannot forward on its own because the
// focusable control is a descendant.
//
// Internal: not exported from any public subpath.

const CONTROL = "input:not([type='hidden']), textarea";

/** The primitive's api plus `focus`, with `clear` refocusing the control. */
export function fieldApi<Api extends { clear(): void }>(api: Api, host: HTMLElement): Api & { focus(): void } {
  const control = (): HTMLElement | null => host.querySelector<HTMLElement>(CONTROL);
  return {
    ...api,
    clear: () => {
      api.clear();
      control()?.focus();
    },
    focus: () => control()?.focus(),
  };
}
