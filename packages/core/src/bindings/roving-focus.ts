// DOM focus for the roving primitives. The primitive decides which item owns
// the tab stop and bumps `focusRequest` when focus must move; only the DOM can
// call `focus()`. This registry keeps the elements the host rendered, keyed by
// the value the primitive names, and focuses the right one when an adapter
// reports a new request after its commit. The first report never focuses:
// a request is acted on only when it differs from the one before.
//
// @experimental — the shape may change in any minor release.

export interface RovingFocusRegistry {
  /** A stable callback ref for one item. */
  readonly refFor: (value: string) => (node: HTMLElement | null) => void;
  /** Called after each commit; focuses `activeValue` when `request` changed. */
  readonly sync: (request: number, activeValue: string) => void;
}

/**
 * Creates the registry. A value with no element (an item that disappeared) is
 * ignored: the primitive's own sync has already moved the tab stop elsewhere.
 */
export function createRovingFocusRegistry(initialRequest: number): RovingFocusRegistry {
  const nodes = new Map<string, HTMLElement>();
  const callbacks = new Map<string, (node: HTMLElement | null) => void>();
  let last = initialRequest;
  return {
    refFor(value) {
      let callback = callbacks.get(value);
      if (callback === undefined) {
        callback = (node) => {
          if (node === null) {
            nodes.delete(value);
            // The element is gone, so nothing outside this map can reach the
            // callback any more. Dropping it keeps a long-lived registry from
            // accumulating one closure per value a list has ever rendered; a
            // remount of the same value creates a fresh one.
            if (callbacks.get(value) === callback) callbacks.delete(value);
          } else {
            nodes.set(value, node);
          }
        };
        callbacks.set(value, callback);
      }
      return callback;
    },
    sync(request, activeValue) {
      if (request === last) return;
      last = request;
      nodes.get(activeValue)?.focus();
    },
  };
}
