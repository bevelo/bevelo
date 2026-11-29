// Shared DOM binding for `checkboxPrimitive`'s native `<input>` slot: syncs
// the HTML `indeterminate` property (which has no content attribute).
//
// @experimental — internal DOM binding helper for checkboxPrimitive.

import type { PrimitiveBoundContext, PrimitiveOptions } from "../primitive";

interface CheckboxBindState {
  readonly indeterminate: boolean;
}

function syncIndeterminate(el: HTMLElement, indeterminate: boolean): void {
  if ("indeterminate" in el) {
    (el as HTMLInputElement).indeterminate = indeterminate;
  }
}

/** Binds `checkboxPrimitive`'s native `input` slot so `.indeterminate` follows state. */
export function bindCheckboxInput<Options extends PrimitiveOptions, State extends CheckboxBindState, Api>(
  el: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const apply = (): void => syncIndeterminate(el, ctx.get().indeterminate === true);
  apply();
  const offSub = ctx.subscribe(apply);
  const offCommit = ctx.onCommit?.(apply);
  return () => {
    offSub();
    offCommit?.();
  };
}
