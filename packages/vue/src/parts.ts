// The composition surface for Vue: a root that creates the instance and
// provides it, and one part per `data-part` the component renders.
//
// The contract matches the React and Solid surfaces: the kit still renders
// every part — its `data-part` element carries the description — and the
// host's own element borrows exactly what a part is: the contract attributes
// and the listeners, projected by `bindPartProjection`. Vue keeps owning the
// host element (its attrs, its children slot); the projection only writes the
// attributes the part owns and the listeners the part declares, and it
// restores the host's own values on unmount.
//
// The instance's element never enters the document in composition mode: it
// stays the detached description the parts resolve against, exactly as the
// React surface's `usePrimitive` keeps it.
//
// What this surface does not do:
//
// - No server projection. SSR renders the host markup; borrowed attributes
//   land on mount.
// - No content fallback and no index/scope selection: a name resolves to the
//   first match in document order.
// - The host's `children` are markup, never the component's own `children`
//   prop — the same contract the React surface keeps.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { defineComponent, h, inject, onBeforeUnmount, provide, ref, watchEffect } from "vue";
import type { Component, ComponentPublicInstance, InjectionKey } from "vue";
import {
  bindPartProjection,
  descriptionOf,
  flush,
  partElement,
  watchParts,
} from "@ui-kit/core";
import type {
  ComponentInstance,
  Description,
  PartProjection,
  PropsOf,
} from "@ui-kit/core";
import type { ComponentFactory, Schema } from "./use-component";

/** The injection key is the factory itself: one component, one instance slot. */
type PartsKey = ComponentFactory<Schema, unknown>;

function describe(root: Element, name: string): Description | undefined {
  const part = partElement(root, name);
  return part === undefined ? undefined : descriptionOf(part);
}

/** `type: null` declarations keep schema props out of `attrs`. */
function declarations(names: readonly string[]): Record<string, { type: null }> {
  const out: Record<string, { type: null }> = {};
  for (const name of names) {
    out[name] = { type: null };
  }
  return out;
}

/**
 * The composition root for one component.
 *
 * It creates the instance from the schema props (`children` stays out, the
 * host's slot children are markup), provides it to the parts below, and
 * renders the root part's element — or nothing but the children when the
 * component portals its root.
 */
export function createVuePartsRoot<Schema_ extends Schema, Api>(
  factory: ComponentFactory<Schema_, Api>,
  options: { portalled?: boolean } = {},
): Component {
  const schema = factory.props as Schema;
  const propNames = Object.keys(schema).filter((key) => key !== "children");
  const props = declarations(propNames);

  return defineComponent({
    name: factory.name + "Root",
    inheritAttrs: false,
    props,
    setup(componentProps, { slots, attrs }) {
      const snapshot = (): Record<string, unknown> => {
        const out: Record<string, unknown> = {};
        for (const key of propNames) {
          out[key] = (componentProps as Record<string, unknown>)[key];
        }
        return out;
      };

      const instance = factory(snapshot() as PropsOf<Schema_>);
      provide(factory as unknown as PartsKey, instance);
      watchEffect(() => {
        instance.update(snapshot() as PropsOf<Schema_>);
        flush();
      });
      onBeforeUnmount(() => instance.dispose());

      const [tag, setTag] = (() => {
        const value = ref(descriptionOf(instance.element)?.tag ?? "div");
        return [value, (next: string) => (value.value = next)] as const;
      })();

      let projection: PartProjection | undefined;
      const bind = (element: Element | ComponentPublicInstance | null): void => {
        projection?.dispose();
        projection = undefined;
        if (!(element instanceof Element)) {
          return;
        }
        projection = bindPartProjection(element, {
          resolve: () => descriptionOf(instance.element),
          watch: (sync) =>
            watchParts(instance.element, () => {
              sync();
              setTag(projection?.description?.tag ?? "div");
            }),
        });
        setTag(projection.description?.tag ?? "div");
      };
      onBeforeUnmount(() => projection?.dispose());

      return () => {
        if (options.portalled === true) {
          return slots.default?.() ?? [];
        }
        return h(tag.value, { ref: bind, ...attrs }, slots.default?.() ?? []);
      };
    },
  });
}

/**
 * One part of a composition surface.
 *
 * The element is the tag the component chose for the part, or `as` when the
 * host names one. Its attributes and listeners are the part's own,
 * projected onto the host element and kept current by `watchParts`.
 */
export function createVuePart(
  factory: ComponentFactory<Schema, unknown>,
  name: string,
  options: { fallbackTag?: string } = {},
): Component {
  const fallback = options.fallbackTag ?? "div";

  return defineComponent({
    name: factory.name + pascal(name),
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      const instance = inject<ComponentInstance<Schema, unknown> | undefined>(
        factory as unknown as InjectionKey<ComponentInstance<Schema, unknown> | undefined>,
      );
      if (instance === undefined) {
        throw new Error(
          `part "${name}": rendered outside its composition root — place it inside the component's Root.`,
        );
      }
      const root = instance.element;
      const resolve = () => describe(root, name);

      const initial = resolve();
      const tag = ref(initial?.tag ?? fallback);

      let projection: PartProjection | undefined;
      const bind = (element: Element | ComponentPublicInstance | null): void => {
        projection?.dispose();
        projection = undefined;
        if (!(element instanceof Element)) {
          return;
        }
        projection = bindPartProjection(element, {
          resolve,
          watch: (sync) =>
            watchParts(root, () => {
              sync();
              tag.value = projection?.description?.tag ?? fallback;
            }),
        });
        tag.value = projection.description?.tag ?? fallback;
      };
      onBeforeUnmount(() => projection?.dispose());

      return () => {
        const { as, ...rest } = attrs as Record<string, unknown>;
        return h(
          (as as string | undefined) ?? tag.value,
          { ref: bind, ...rest },
          slots.default?.() ?? [],
        );
      };
    },
  });
}

function pascal(name: string): string {
  return name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}
