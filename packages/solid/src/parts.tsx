// The composition surface for Solid: a root that creates the instance and
// provides it, and one part per `data-part` the component renders.
//
// The contract is the same one the React surface keeps: the kit still renders
// every part — its `data-part` element carries the description — and the
// host's own element borrows exactly what a part is: the contract attributes
// (`data-state`, `aria-*`, `role`) and the listeners, projected by
// `bindPartProjection`. The host keeps the tag (or overrides it with `as`)
// and the children. Attribute and listener writes are diffed per patch, so a
// state change reaches the host element in the same flush the kit's own
// element sees.
//
// What this surface does not do, so a host picks it for the right component:
//
// - No server projection. SSR renders the host markup; the borrowed
//   attributes land on mount. The kit's own tree is not serialized either —
//   composition is a client-side escape hatch.
// - No content fallback. A part's children are the host's; the component's
//   own content for that element is not reproduced.
// - No index/scope selection. A name resolves to the first match in document
//   order; a component that renders a part repeatedly is composed by the
//   host writing the elements itself.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { createEffect, createSignal, onCleanup, onMount, splitProps, useContext } from "solid-js";
import type { Context, JSX } from "solid-js";
import { Dynamic } from "solid-js/web";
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
} from "@ui-kit/core";
import type { ComponentFactory, PublicPropsOf, Schema, SolidComponent } from "./component";

/** What a parts root provides to the parts below it. */
export interface PartsContextValue {
  readonly instance: ComponentInstance<Schema, unknown>;
}

export type PartsContext = Context<PartsContextValue | undefined>;

function describe(root: Element, name: string): Description | undefined {
  const part = partElement(root, name);
  return part === undefined ? undefined : descriptionOf(part);
}

/**
 * The composition root for one component.
 *
 * It creates the instance from the schema props (children and `as` stay
 * out), provides it to the parts, and renders the root part's element with
 * the host's children inside — unless the component portals its root, in
 * which case there is no element to project and the children render bare,
 * exactly as the React surface's portalled branch does.
 */
export function createSolidPartsRoot<Schema_ extends Schema, Api>(
  factory: ComponentFactory<Schema_, Api>,
  context: PartsContext,
  options: { portalled?: boolean } = {},
): SolidComponent<PublicPropsOf<Schema_, Record<string, never>> & { children?: JSX.Element }> {
  const schema = factory.props as Schema;
  // `children` is the host's markup, never a schema prop: the React surface
  // strips it the same way, so a component's own content prop stays
  // unreachable in composition mode by contract.
  const propNames = Object.keys(schema).filter((key) => key !== "children");

  function Root(props: Record<string, unknown>): JSX.Element {
    const [local, rest] = splitProps(props, [...propNames, "children", "as"]);
    const snapshot = (): Record<string, unknown> => {
      const out: Record<string, unknown> = {};
      for (const key of propNames) {
        out[key] = local[key];
      }
      return out;
    };

    const instance = factory(snapshot() as never);
    createEffect(() => {
      instance.update(snapshot() as never);
      flush();
    });
    onCleanup(() => instance.dispose());

    const [tag, setTag] = createSignal(descriptionOf(instance.element)?.tag ?? "div");
    let host!: HTMLElement;
    let projection: PartProjection | undefined;
    onMount(() => {
      projection = bindPartProjection(host, {
        resolve: () => descriptionOf(instance.element),
        watch: (sync) =>
          watchParts(instance.element, () => {
            sync();
            setTag(projection?.description?.tag ?? "div");
          }),
      });
      setTag(projection.description?.tag ?? "div");
    });
    onCleanup(() => projection?.dispose());

    return (
      <context.Provider
        value={{ instance: instance as unknown as ComponentInstance<Schema, unknown> }}
      >
        {options.portalled === true ? (
          (local["children"] as JSX.Element | undefined)
        ) : (
          <Dynamic
            component={(local["as"] ?? tag()) as string}
            ref={(element: HTMLElement) => {
              host = element;
            }}
            {...rest}
          >
            {local["children"] as JSX.Element}
          </Dynamic>
        )}
      </context.Provider>
    );
  }

  return Root as unknown as SolidComponent<
    PublicPropsOf<Schema_, Record<string, never>> & { children?: JSX.Element }
  >;
}

/**
 * One part of a composition surface.
 *
 * The element is the tag the component chose for the part (read from its
 * description once the instance has rendered), or `as` when the host names
 * one. Its attributes and listeners are the part's own, projected onto the
 * host element and kept current by `watchParts`.
 */
export function createSolidPart(
  context: PartsContext,
  name: string,
  options: { fallbackTag?: string } = {},
): SolidComponent<Record<string, unknown>> {
  const fallback = options.fallbackTag ?? "div";

  function Part(props: Record<string, unknown>): JSX.Element {
    const value = useContext(context);
    if (value === undefined) {
      throw new Error(
        `part "${name}": rendered outside its composition root — place it inside the component's Root.`,
      );
    }
    const [local, rest] = splitProps(props, ["as", "children"]);
    const root = value.instance.element;
    const resolve = () => describe(root, name);

    const initial = resolve();
    const [tag, setTag] = createSignal(initial?.tag ?? fallback);

    let host!: HTMLElement;
    let projection: PartProjection | undefined;
    onMount(() => {
      projection = bindPartProjection(host, {
        resolve,
        watch: (sync) =>
          watchParts(root, () => {
            sync();
            setTag(projection?.description?.tag ?? fallback);
          }),
      });
      setTag(projection.description?.tag ?? fallback);
    });
    onCleanup(() => projection?.dispose());

    return (
      <Dynamic
        component={(local["as"] ?? tag()) as string}
        ref={(element: HTMLElement) => {
          host = element;
        }}
        {...rest}
      >
        {local["children"]}
      </Dynamic>
    );
  }

  return Part as unknown as SolidComponent<Record<string, unknown>>;
}
