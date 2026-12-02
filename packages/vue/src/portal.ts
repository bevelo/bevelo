// The Vue portal target shared by overlay parts. The adapter owns the DOM node;
// primitives only describe whether a part is portalled. `layerRoot()` is the
// default: a top-layer panel lives beside the document's other overlays. A host
// can provide a container (a shadow root, an iframe's body) to move the layer
// under its own tree.
//
// Internal: not exported from any public subpath.

import { getCurrentInstance, inject, provide } from "vue";
import type { ComponentInternalInstance, InjectionKey } from "vue";
import { layerRoot } from "@bevelo/dom";

const key: InjectionKey<HTMLElement | DocumentFragment | undefined> = Symbol("bevelo-portal-target");

// `inject` reads the parent's provides only, so the component that provided a
// container would not see it for its own portalled parts without this record.
const own = new WeakMap<ComponentInternalInstance, HTMLElement | DocumentFragment>();

/** The element portalled parts render into: the host's container, or the layer root. */
export function usePortalTarget(): HTMLElement | DocumentFragment {
  const instance = getCurrentInstance();
  const mine = instance === null ? undefined : own.get(instance);
  return mine ?? inject(key, undefined) ?? layerRoot();
}

/** The component's own portalled parts and every one beneath render into `container` instead of the layer root. */
export function providePortalTarget(container: HTMLElement | DocumentFragment | undefined): void {
  const instance = getCurrentInstance();
  if (instance !== null && container !== undefined) own.set(instance, container);
  provide(key, container);
}
