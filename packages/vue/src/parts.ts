// The composition surface for Vue: a root that creates the primitive instance
// and provides it, and one component per part. A host that wants the kit's
// whole element uses the wrapper; this file is for the host that places the
// pieces itself.
//
// The contract matches the React and Solid surfaces: every element is Vue's,
// with the primitive's attributes and listeners on it through `renderPart`.
// The primitive never owns DOM, so composition uses the same path as the
// wrappers, with the host choosing where each part goes.
//
// The root routes props by `primitive.optionNames`: anything else is an
// element prop, so `aria-*`, `class` and data attributes reach the element
// rather than the primitive. A part accepts `index`/`scope` to select a
// repetition, the same address the primitive's `part()` takes.
//
// @experimental — may change in any minor release.

import { defineComponent, inject, provide } from "vue";
import type { Component, InjectionKey, VNodeChild } from "vue";
import type { PrimitiveFactory, PrimitiveOptions } from "@bevelo/core";
import { renderPart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";

type AnyPrimitive = PrimitiveFactory<PrimitiveOptions, unknown, unknown>;
type AnyHandle = HeadlessHandle<PrimitiveOptions, unknown, unknown>;

/** One injection key per primitive: a part resolves the instance of its own root. */
const keys = new WeakMap<AnyPrimitive, InjectionKey<AnyHandle>>();

function keyFor(primitive: AnyPrimitive): InjectionKey<AnyHandle> {
  let key = keys.get(primitive);
  if (key === undefined) {
    key = Symbol(primitive.name + "-composition");
    keys.set(primitive, key);
  }
  return key;
}

function pascal(name: string): string {
  return name
    .split(/[-_]/u)
    .map((piece) => piece.charAt(0).toUpperCase() + piece.slice(1))
    .join("");
}

/** `type: null` declarations keep option props out of `attrs`. */
function declarations(names: readonly string[]): Record<string, { type: null }> {
  const out: Record<string, { type: null }> = {};
  for (const name of names) {
    out[name] = { type: null };
  }
  return out;
}

/**
 * The composition root for one primitive.
 *
 * It creates the instance from the option props, provides it to the parts
 * below, and renders the root part's element with the host's attrs and slot
 * children inside it. `portal: true` renders the root into the layer root,
 * the overlay-panel case.
 */
export function createVuePartsRoot<Options extends PrimitiveOptions, State, Api>(
  primitive: PrimitiveFactory<Options, State, Api>,
  options: { portal?: boolean } = {},
): Component {
  const optionNames = primitive.optionNames.filter((key) => key !== "children");
  return defineComponent({
    name: pascal(primitive.name) + "Root",
    inheritAttrs: false,
    props: declarations(optionNames),
    setup(props, { slots, attrs }) {
      const handle = usePrimitive(primitive, props as Options);
      provide(keyFor(primitive as unknown as AnyPrimitive), handle as unknown as AnyHandle);
      const address = options.portal === true ? { portal: true } : undefined;
      return () =>
        renderPart(
          handle as unknown as AnyHandle,
          "root",
          attrs as Record<string, unknown>,
          slots.default?.(),
          address,
        );
    },
  });
}

/**
 * One part of the composition. It resolves the instance the root provides and
 * renders the part's element with the host's attrs and slot children. `index`
 * and `scope` select a repetition; `portal` renders the part into the layer
 * root. A part outside its root throws, because the contract it would borrow
 * does not exist.
 */
export function createVuePart<Options extends PrimitiveOptions, State, Api>(
  primitive: PrimitiveFactory<Options, State, Api>,
  name: string,
  options: {
    portal?: boolean;
    /** Content from the part's own state when the host passes no default slot. */
    fallback?: (state: Record<string, unknown>) => VNodeChild;
  } = {},
): Component {
  return defineComponent({
    name: pascal(primitive.name) + pascal(name),
    inheritAttrs: false,
    props: {
      index: { type: Number, required: false, default: undefined },
      itemId: { type: String, required: false, default: undefined },
      scope: { type: String, required: false, default: undefined },
    },
    setup(props, { slots, attrs }) {
      const handle = inject(keyFor(primitive as unknown as AnyPrimitive), undefined);
      if (handle === undefined) {
        throw new Error(
          "<" + pascal(name) + "> is outside its composition root.",
        );
      }
      return () => {
        const address: { index?: number; id?: string; scope?: string; portal?: boolean } = {};
        if (typeof props.index === "number") address.index = props.index;
        if (typeof props.itemId === "string") address.id = props.itemId;
        if (typeof props.scope === "string") address.scope = props.scope;
        if (options.portal === true) address.portal = true;
        const at = Object.keys(address).length === 0 ? undefined : address;
        const fallback = options.fallback;
        const children =
          slots.default !== undefined || fallback === undefined
            ? slots.default?.()
            : fallback((handle.part(name, at)?.state ?? {}) as Record<string, unknown>);
        return renderPart(
          handle,
          name,
          attrs as Record<string, unknown>,
          children,
          at,
        );
      };
    },
  });
}
