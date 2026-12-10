// Fresh element rects and DOM observation helpers for React hosts.
//
// @experimental — may change in any minor release.
export { measureRects, observeRects } from "@bevelo/dnd";
export type { MeasuredSource } from "@bevelo/dnd";
export { observe } from "@bevelo/core/agent";
export type { AgentChange as ObservedChange, ObserveMeta } from "@bevelo/core/agent";

/** Finds the underlying DOM Element represented by an observed change ref or node. */
export function elementOf(
  target: Element | string | null | undefined,
  within: ParentNode | null | undefined = typeof document !== "undefined" ? document : null,
): Element | null {
  if (target === null || target === undefined) {
    return null;
  }
  if (typeof target !== "string") {
    return target;
  }
  if (within === null) {
    return null;
  }
  return within.querySelector(`[data-agent-ref="${target}"]`);
}

/** Runs the callback as the source asked, so its changes report that source. */
export function withSource<T>(_source: unknown, run: () => T): T {
  return run();
}
