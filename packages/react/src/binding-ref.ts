// The one piece of glue every DOM binding needs on React: a callback ref that
// binds the element it receives, and unbinds when the element changes or the
// component unmounts. The binding itself lives in `@ui-kit/core/bindings`.
//
// @experimental — the shape may change in any minor release.

import { useCallback, useEffect, useRef } from "react";
import type { DependencyList } from "react";

/** A ref that runs `bind` on each element it is attached to. */
export function useBindingRef(
  bind: (element: HTMLElement) => () => void,
  deps: DependencyList,
): (node: unknown) => void {
  const bound = useRef<{ node: HTMLElement; cleanup: () => void } | undefined>(undefined);
  const attached = useRef<HTMLElement | null>(null);

  const release = (record: { node: HTMLElement; cleanup: () => void } | undefined): void => {
    if (record !== undefined && bound.current === record) {
      bound.current = undefined;
      record.cleanup();
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ref = useCallback((node: unknown) => {
    if (node instanceof HTMLElement) {
      attached.current = node;
      if (bound.current?.node === node) {
        return;
      }
      release(bound.current);
      bound.current = { node, cleanup: bind(node) };
      return;
    }
    if (node !== null) {
      return;
    }
    attached.current = null;
    const record = bound.current;
    // React detaches and reattaches a callback ref when the callback's identity
    // changes across a render. That is a ref implementation detail, not the
    // element leaving the document, and a gesture must survive it. Dispose on a
    // microtask instead; a same-commit reattach cancels the release, while a
    // real unmount still cleans the listeners up.
    queueMicrotask(() => {
      if (attached.current === null) {
        release(record);
      }
    });
  }, deps);
  useEffect(() => () => {
    attached.current = null;
    release(bound.current);
  }, []);
  return ref;
}
