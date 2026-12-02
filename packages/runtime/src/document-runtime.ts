// Document-scoped runtime services: one FrameLoop, one Environment, and one
// RectCache per Document (with a lazy SSR fallback when no document exists).
//
// Each service is built on first access through its own accessor, so a bundle
// that only reaches `frameLoopOf` never contains the environment or rect-cache
// code. `getDocumentRuntime` bundles all three behind lazy getters.
//
// @stable — follows semver.

import { createEnvironment } from "./env";
import { createFrameLoop } from "./frame";
import { createRectCache } from "./measure";
import type { Environment, FrameLoop, RectCache } from "./types";

/**
 * Shared live-DOM runtime instances scoped to a single `Document`. Each
 * service is created on first access.
 * @stable — follows semver.
 */
export interface DocumentRuntime {
  readonly doc: Document | null;
  readonly view: Window | null;
  readonly frame: FrameLoop;
  readonly env: Environment;
  readonly rects: RectCache;
  dispose(): void;
}

interface Services {
  readonly doc: Document | null;
  frame?: FrameLoop;
  env?: Environment;
  rects?: RectCache;
  runtime?: DocumentRuntime;
}

const servicesByDoc = new WeakMap<Document, Services>();
let ssrServices: Services | null = null;

function resolveDoc(doc: Document | undefined): Document | null {
  return doc ?? (typeof document === "undefined" ? null : document);
}

function servicesOf(doc: Document | undefined): Services {
  const target = resolveDoc(doc);
  if (target === null) {
    return (ssrServices ??= { doc: null });
  }
  let services = servicesByDoc.get(target);
  if (services === undefined) {
    services = { doc: target };
    servicesByDoc.set(target, services);
  }
  return services;
}

function frameIn(services: Services): FrameLoop {
  return (services.frame ??= createFrameLoop(services.doc ?? undefined));
}

function envIn(services: Services): Environment {
  return (services.env ??= createEnvironment(services.doc?.defaultView ?? undefined));
}

function rectsIn(services: Services): RectCache {
  return (services.rects ??= createRectCache(services.doc ?? undefined));
}

function release(services: Services): void {
  if (services.doc === null) {
    if (ssrServices === services) ssrServices = null;
  } else if (servicesByDoc.get(services.doc) === services) {
    servicesByDoc.delete(services.doc);
  }
  services.frame?.dispose();
  services.env?.dispose();
  services.rects?.dispose();
}

/**
 * Returns the shared `FrameLoop` for `doc` (defaulting to the global
 * `document`, or an SSR-safe loop when `document` is undefined), creating it
 * on first call.
 * @stable — follows semver.
 */
export function frameLoopOf(doc?: Document): FrameLoop {
  return frameIn(servicesOf(doc));
}

/**
 * Returns the shared `Environment` for `doc`'s window, creating it on first
 * call. Same document defaulting as `frameLoopOf`.
 * @stable — follows semver.
 */
export function environmentOf(doc?: Document): Environment {
  return envIn(servicesOf(doc));
}

/**
 * Returns the shared `RectCache` for `doc`, creating it on first call. Same
 * document defaulting as `frameLoopOf`.
 * @stable — follows semver.
 */
export function rectCacheOf(doc?: Document): RectCache {
  return rectsIn(servicesOf(doc));
}

/**
 * Disposes every service created for `doc`; the next accessor call builds a
 * fresh one. Same document defaulting as `frameLoopOf`.
 * @stable — follows semver.
 */
export function disposeDocumentRuntime(doc?: Document): void {
  const target = resolveDoc(doc);
  const services = target === null ? ssrServices : servicesByDoc.get(target);
  if (services !== undefined && services !== null) release(services);
}

/**
 * Returns the shared `DocumentRuntime` for `doc` (defaulting to the global
 * `document`, or an SSR-safe inert runtime when `document` is undefined).
 * Prefer `frameLoopOf`, `environmentOf` or `rectCacheOf` when only one
 * service is needed: this bundle pulls all three into the build.
 * @stable — follows semver.
 */
export function getDocumentRuntime(doc?: Document): DocumentRuntime {
  const services = servicesOf(doc);
  return (services.runtime ??= {
    doc: services.doc,
    view: services.doc?.defaultView ?? null,
    get frame() {
      return frameIn(services);
    },
    get env() {
      return envIn(services);
    },
    get rects() {
      return rectsIn(services);
    },
    dispose(): void {
      release(services);
    },
  });
}
