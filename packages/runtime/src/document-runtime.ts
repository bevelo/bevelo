// Document-scoped runtime bundle: one FrameLoop, one Environment, and one
// RectCache per Document (with a lazy SSR fallback when no document exists).
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import { createEnvironment } from "./env";
import { createFrameLoop } from "./frame";
import { createRectCache } from "./measure";
import type { Environment, FrameLoop, RectCache } from "./types";

/**
 * Shared live-DOM runtime instances scoped to a single `Document`.
 * @experimental
 */
export interface DocumentRuntime {
  readonly doc: Document | null;
  readonly view: Window | null;
  readonly frame: FrameLoop;
  readonly env: Environment;
  readonly rects: RectCache;
  dispose(): void;
}

const runtimes = new WeakMap<Document, DocumentRuntime>();
let ssrRuntime: DocumentRuntime | null = null;

function createRuntime(doc: Document | null, onDispose: () => void): DocumentRuntime {
  const view = doc?.defaultView ?? null;
  const frame = createFrameLoop(doc ?? undefined);
  const env = createEnvironment(view ?? undefined);
  const rects = createRectCache(doc ?? undefined);
  let disposed = false;

  return {
    doc,
    view,
    frame,
    env,
    rects,
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      onDispose();
      frame.dispose();
      env.dispose();
      rects.dispose();
    },
  };
}

/**
 * Returns the shared `DocumentRuntime` for `doc` (defaulting to the global
 * `document`, or an SSR-safe inert runtime when `document` is undefined).
 * @experimental
 */
export function getDocumentRuntime(doc?: Document): DocumentRuntime {
  const target = doc ?? (typeof document === "undefined" ? null : document);
  if (target === null) {
    if (ssrRuntime === null) {
      ssrRuntime = createRuntime(null, () => {
        ssrRuntime = null;
      });
    }
    return ssrRuntime;
  }
  let runtime = runtimes.get(target);
  if (runtime === undefined) {
    runtime = createRuntime(target, () => {
      if (runtimes.get(target) === runtime) {
        runtimes.delete(target);
      }
    });
    runtimes.set(target, runtime);
  }
  return runtime;
}
