// Shared DOM binding for `loaderPrimitive`: reconciles `loading` transitions
// across commits via `syncLoading()` and clears pending timers on unmount.
//
// @experimental — internal DOM binding helper for loaderPrimitive.

import type { PrimitiveBoundContext, PrimitiveOptions } from "../primitive";

interface LoaderBindApi {
  syncLoading(): void;
  cancel(): void;
}

/** Binds `loaderPrimitive` root lifecycle to `syncLoading()` and `cancel()`. */
export function bindLoaderRoot<Options extends PrimitiveOptions, State, Api extends LoaderBindApi>(
  _el: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  ctx.api.syncLoading();
  const offSub = ctx.subscribe(() => ctx.api.syncLoading());
  const offCommit = ctx.onCommit?.(() => ctx.api.syncLoading());
  return () => {
    offSub();
    offCommit?.();
    ctx.api.cancel();
  };
}
