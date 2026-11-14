// Turning a component definition into a React component.
//
// The rendered React tree is one empty container element the instance's element
// is placed inside. React therefore never diffs the component's internals: the
// instance patches its own DOM, and React decides where that DOM lives. It also
// means the same definition renders identically in the custom-element adapter,
// because neither adapter knows anything the component does not tell it.
//
// Placement happens in a layout effect, not during render: a ref is not set
// until after the render, and doing DOM work during render is what makes
// StrictMode double-renders observable.

import { createElement as reactCreateElement, useRef } from "react";
import type { PropsOf, PropSpec } from "@ui-next/core";
import type { ComponentFactory } from "./use-component";
import { useComponent, useIsomorphicLayoutEffect } from "./use-component";

type Schema = Record<string, PropSpec<unknown>>;

export interface ReactComponentOptions {
  /** The element React renders as the container. Defaults to "div". */
  container?: string;
}

type RefProp<Ref> =
  | { current: Ref | null }
  | ((value: Ref | null) => void)
  | null
  | undefined;

/**
 * Wraps a component definition as a React component.
 *
 * `ref` receives the **instance** (or whatever `refValue` maps it to), not the
 * DOM node: the point of reaching for a ref here is the imperative api
 * (`.press()`, `.setValue()`, `.pending`), and `instance.element` is the node.
 */
export function createReactComponent<
  Schema_ extends Schema,
  Api,
  Ref = unknown,
>(
  factory: ComponentFactory<Schema_, Api>,
  options: ReactComponentOptions & {
    refValue?: ((instance: { api: Api; element: HTMLElement }) => Ref) | undefined;
  } = {},
) {
  const container = options.container ?? "div";
  const refValue = options.refValue;

  function Component(
    props: PropsOf<Schema_> & { ref?: RefProp<Ref> },
  ) {
    const { ref, ...rest } = props;
    const instance = useComponent(factory, rest as PropsOf<Schema_>);
    const host = useRef<HTMLDivElement | null>(null);

    // Place the element into React's container, and re-place it only if the
    // container node itself changed.
    useIsomorphicLayoutEffect(() => {
      const parent = host.current;
      if (parent && instance.element.parentElement !== parent) {
        parent.replaceChildren(instance.element);
      }
    });

    useIsomorphicLayoutEffect(() => {
      if (!ref) {
        return;
      }
      const value = refValue ? refValue(instance) : ((instance as unknown) as Ref);
      if (typeof ref === "function") {
        ref(value);
        return () => ref(null);
      }
      ref.current = value;
      return () => {
        ref.current = null;
      };
    });

    return reactCreateElement(container, { ref: host });
  }

  Component.displayName = factory.name;
  return Component;
}
