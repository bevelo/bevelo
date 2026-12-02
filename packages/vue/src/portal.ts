// The Vue portal target shared by overlay parts. The adapter owns the DOM node;
// primitives only describe whether a part is portalled. `layerRoot()` is the
// default: a top-layer panel lives beside the document's other overlays. A host
// can provide a container (a shadow root, an iframe's body) to move the layer
// under its own tree.
//
// @experimental — the headless Vue path is new; the shape may change in any
// minor release.

import { inject, provide } from "vue";
import type { InjectionKey } from "vue";
import { layerRoot } from "@bevelo/dom";

const key: InjectionKey<HTMLElement | DocumentFragment | undefined> = Symbol("bevelo-portal-target");

/** The element portalled parts render into: the host's container, or the layer root. */
export function usePortalTarget(): HTMLElement | DocumentFragment {
  const given = inject(key, undefined);
  return given ?? layerRoot();
}

/** Every portalled part beneath renders into `container` instead of the layer root. */
export function providePortalTarget(container: HTMLElement | DocumentFragment | undefined): void {
  provide(key, container);
}
