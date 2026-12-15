// Document-scoped services: one FrameLoop, one Environment, and one RectCache per
// Document (or one SSR set when no document exists), each built on first access by
// its own accessor, so a bundle that reaches only `frameLoopOf` carries neither of
// the others.
//
// @stable — follows semver.

import { createEnvironment } from "./env";
import { createFrameLoop } from "./frame";
import { createRectCache } from "./measure";
import type { Environment, FrameLoop, RectCache } from "./types";

interface Services {
  readonly doc: Document | null;
  frame?: FrameLoop;
  env?: Environment;
  rects?: RectCache;
}

const byDoc = /* @__PURE__ */ new WeakMap<Document, Services>();
let ssr: Services | undefined;

function servicesOf(doc = typeof document === "undefined" ? undefined : document): Services {
  if (doc === undefined) return (ssr ??= { doc: null });
  let services = byDoc.get(doc);
  if (services === undefined) byDoc.set(doc, (services = { doc }));
  return services;
}

/**
 * The shared `FrameLoop` for `doc` (default: the global `document`, or an SSR-safe
 * loop when there is none), created on first call.
 * @stable — follows semver.
 */
export const frameLoopOf = (doc?: Document): FrameLoop => {
  const s = servicesOf(doc);
  return (s.frame ??= createFrameLoop(s.doc ?? undefined));
};

/**
 * The shared `Environment` for `doc`'s window, created on first call.
 * @stable — follows semver.
 */
export const environmentOf = (doc?: Document): Environment => {
  const s = servicesOf(doc);
  return (s.env ??= createEnvironment(s.doc?.defaultView ?? undefined));
};

/**
 * The shared `RectCache` for `doc`, created on first call.
 * @stable — follows semver.
 */
export const rectCacheOf = (doc?: Document): RectCache => {
  const s = servicesOf(doc);
  return (s.rects ??= createRectCache(s.doc ?? undefined));
};

/**
 * Disposes every service created for `doc`; the next access builds fresh ones.
 * @stable — follows semver.
 */
export function disposeDocumentRuntime(doc?: Document): void {
  const s = servicesOf(doc);
  if (s.doc === null) ssr = undefined;
  else byDoc.delete(s.doc);
  s.frame?.dispose();
  s.env?.dispose();
  s.rects?.dispose();
}
