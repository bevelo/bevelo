// The React portal target shared by overlay parts. The adapter owns the DOM node;
// primitives only describe whether a part is portalled.
//
// @experimental: the shape may change in any minor release.

import { createContext, useContext } from "react";
import type { Context, ReactNode } from "react";

type PortalTarget = HTMLElement | DocumentFragment | undefined;

const PORTAL_TARGET_CONTEXT_KEY = Symbol.for("@bevelo/react/PortalTargetContext");

function sharedPortalTargetContext(): Context<PortalTarget> {
  const store = globalThis as Record<symbol, Context<PortalTarget> | undefined>;
  let ctx = store[PORTAL_TARGET_CONTEXT_KEY];
  if (ctx === undefined) {
    ctx = createContext<PortalTarget>(undefined);
    store[PORTAL_TARGET_CONTEXT_KEY] = ctx;
  }
  return ctx;
}

/**
 * The element a portalled part renders into, when the host supplies one.
 *
 * Stored under `Symbol.for("@bevelo/react/PortalTargetContext")` on `globalThis`
 * so separately built example bundles share the host's portal target context.
 *
 * @internal
 */
export const PortalTargetContext = sharedPortalTargetContext();

/** The element the current part should portal into, or undefined for the layer root. */
export function usePortalTarget(): PortalTarget {
  return useContext(PortalTargetContext);
}

/**
 * Wraps children so every portalled part beneath renders into `target`,
 * preserving any outer `PortalTargetProvider` when `container` is omitted.
 */
export function PortalTargetProvider(props: {
  readonly container?: PortalTarget;
  readonly children?: ReactNode;
}): ReactNode {
  const inherited = useContext(PortalTargetContext);
  const value = props.container ?? inherited;
  return (
    <PortalTargetContext.Provider value={value}>
      {props.children}
    </PortalTargetContext.Provider>
  );
}
