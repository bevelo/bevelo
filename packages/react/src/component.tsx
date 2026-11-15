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
//
// The one prop the adapter translates is `children`: components that take their
// content as a description list declare `children: prop.list()`, and a React
// host writes JSX there. The conversion lives in ./children; the adapter only
// decides *when* it applies (the schema says the prop is a list) so every other
// prop stays a pass-through and data props such as `items` keep working.

import { createElement as reactCreateElement, useRef } from "react";
import type { ReactNode } from "react";
import type { Child, PropsOf, PropSpec } from "@ui-kit/core";
import type { ComponentFactory } from "./use-component";
import { useComponent, useIsomorphicLayoutEffect } from "./use-component";
import { toChildren } from "./children";

type Schema = Record<string, PropSpec<unknown>>;

export interface ReactComponentOptions {
  /** The element React renders as the container. Defaults to "div". */
  container?: string;
  /**
   * Props whose value is a React function returning content, converted before the
   * component sees them.
   *
   * `children` is converted by the schema (a list means React nodes). A *callback*
   * prop that returns content cannot be detected that way — its schema says
   * `fn` — so the component that offers one declares the conversion here. The
   * converter receives the host's function and must return the function the
   * component expects (e.g. one whose result went through `toChildren`).
   */
  renderProps?: Record<string, (value: unknown) => unknown> | undefined;
}

type RefProp<Ref> =
  | { current: Ref | null }
  | ((value: Ref | null) => void)
  | null
  | undefined;

/**
 * The props a React host passes.
 *
 * A component whose `children` prop is a list takes React nodes there: JSX
 * elements, text, fragments, arrays, or a description list a host already
 * built. Every other prop is the schema's own type. A schema without a list
 * `children` prop keeps the schema's props as they are, so a stray children
 * attribute is not silently invented for components that render their own
 * content (slider, input, ...), and a data child prop stays opaque.
 *
 * The value type stands in for the runtime kind because `PropSpec`'s kind is
 * not carried in its type parameter: "a children prop whose value is an array"
 * is the same prop the adapter converts, and it is the only shape a host could
 * pass either way.
 */
type ReactPropsOf<Schema_ extends Schema> = Schema_ extends {
  children: PropSpec<infer Value>;
}
  ? Value extends readonly unknown[]
    ? Omit<PropsOf<Schema_>, "children"> & { children?: ReactNode | readonly Child[] }
    : PropsOf<Schema_>
  : PropsOf<Schema_>;

/**
 * The props for a component that offers a content-returning callback.
 *
 * A renderRow-style prop is typed in the schema as a function returning Child[];
 * a React host hands it a function returning ReactNode, and the declared converter
 * runs before the component sees it. The signature is deliberately permissive: the
 * adapter cannot know the argument list, only that the result is React content.
 */
type WidenedRenderProps<W extends string> = [W] extends [never]
  ? unknown
  : {
      // any[] rather than never[]: the adapter does not know a callback prop's
      // arguments, only that the host's result is React content.
      [K in W]?: ((...args: any[]) => ReactNode | readonly Child[]) | undefined;
    };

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
  Widened extends string = never,
>(
  factory: ComponentFactory<Schema_, Api>,
  options: ReactComponentOptions & {
    renderProps?: { [K in Widened]: (value: unknown) => unknown } | undefined;
    refValue?: ((instance: { api: Api; element: HTMLElement }) => Ref) | undefined;
  } = {},
) {
  const container = options.container ?? "div";
  const refValue = options.refValue;
  const renderProps = (options.renderProps ?? {}) as Record<string, (value: unknown) => unknown>;
  // Read once: the schema is a property of the definition, not of a render.
  const schema = factory.props as Record<string, PropSpec<unknown> | undefined>;
  const convertsChildren = schema["children"]?.kind === "list";

  type PublicProps = Omit<ReactPropsOf<Schema_>, Widened> & WidenedRenderProps<Widened>;

  function Component(
    props: PublicProps & { ref?: RefProp<Ref> },
  ) {
    // The public props are wider than the schema's only in `children`; the
    // instance's props are the schema's, so the shape is read back through it.
    const given = props as unknown as PropsOf<Schema_> & { ref?: RefProp<Ref> };
    const { ref, ...rest } = given;
    const content = (rest as Record<string, unknown>)["children"];
    let translated: Record<string, unknown> | undefined;
    if (convertsChildren && content !== undefined) {
      translated = { ...rest, children: toChildren(content as ReactNode) };
    }
    for (const [name, convert] of Object.entries(renderProps)) {
      const value = (translated ?? rest)[name];
      if (value === undefined) {
        continue;
      }
      translated = { ...(translated ?? rest), [name]: convert(value) };
    }
    const instanceProps: PropsOf<Schema_> = (translated ?? (rest as Record<string, unknown>)) as unknown as PropsOf<Schema_>;
    const instance = useComponent(factory, instanceProps);
    const host = useRef<HTMLDivElement | null>(null);

    // Place the element into React's container, and re-place it only if the
    // container node itself changed. A component whose root is portalled has
    // already been placed under the platform's layer root by the renderer:
    // moving it here would take it out of that root and defeat the portal
    // (an ancestor's overflow could clip it again), so an element that already
    // has a parent is left where the renderer put it.
    useIsomorphicLayoutEffect(() => {
      const parent = host.current;
      const element = instance.element;
      if (!parent || element.parentElement !== null) {
        return;
      }
      parent.replaceChildren(element);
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