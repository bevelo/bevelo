// The React portal target shared by overlay parts. The adapter owns the DOM node;
// primitives only describe whether a part is portalled.
//
// @experimental: the shape may change in any minor release.

import { createContext, useContext } from "react";

/**
 * The element a portalled part renders into, when the host supplies one.
 *
 * `layerRoot()` is the default: a top-layer panel lives beside the document's
 * other overlays. A `container` prop on a popover/tooltip/select/menu moves it
 * under that element instead — a shadow root, an iframe's body, or a stacking
 * context the host owns — while the keyboard order and dismissal contract stay
 * the same.
 *
 * @internal
 */
export const PortalTargetContext = createContext<
  HTMLElement | DocumentFragment | undefined
>(undefined);

/** The element the current part should portal into, or undefined for the layer root. */
export function usePortalTarget(): HTMLElement | DocumentFragment | undefined {
  return useContext(PortalTargetContext);
}

/**
 * Wraps children so every portalled part beneath renders into `target`.
 * `undefined` restores the default layer root.
 */
export function PortalTargetProvider(props: {
  readonly container?: HTMLElement | DocumentFragment | undefined;
  readonly children?: React.ReactNode;
}): React.ReactNode {
  return (
    <PortalTargetContext.Provider value={props.container}>
      {props.children}
    </PortalTargetContext.Provider>
  );
}
