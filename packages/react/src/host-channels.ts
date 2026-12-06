// The host's channels and the render prop every wrapper accepts: a wrapper that
// opts into the host's channels forwards them through `hostChannelProps`, and
// every wrapper accepts `render`.
//
// Internal: not exported from any public subpath.

import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

/** Ref callback that assigns `holder.current` only when `matches(node)` holds. */
export function elementRef<T extends Element>(
  holder: { current: T | null },
  matches: (node: Element) => node is T,
): (node: Element | null) => void {
  return (node) => {
    holder.current = node !== null && matches(node) ? node : null;
  };
}

/** True when a host content prop carries renderable content. */
export function hasContent(value: unknown): boolean {
  return value !== undefined && value !== null && value !== false && value !== "";
}

/**
 * The host's own channels: the three hooks a host reaches for when the kit's
 * attributes are not the whole story.
 *
 * They are a wrapper opt-in because forwarding them is a promise about the
 * element: `className` joins the component's classes (the kit writes none, but
 * a host may nest two of its own), `data-*` becomes an attribute a stylesheet
 * can select exactly like the kit's own, and `style` is applied property by
 * property so a component's inline extent (a sheet's height, a slider's
 * position) survives the host's override instead of being erased.
 */
export interface HostChannels {
  className?: string | undefined;
  style?: Readonly<Record<string, string | number>> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}

/**
 * The host's channels as React props, for the direct path.
 *
 * React owns every element a wrapper renders, so the host's channels arrive as
 * props and React is the only writer. The rules: `data-*` and `aria-*` pass through (a `true` value becomes the empty string a
 * boolean attribute reads as), `className` is a string React writes verbatim, and
 * `style` is an object React applies property by property so a component's own
 * inline values survive where the host did not override them.
 *
 * A dropped prop is removed by React itself, an attribute it no longer receives
 * included, so there is no bookkeeping here.
 */
export function hostChannelProps(channels: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(channels)) {
    if (value === undefined || value === false) {
      continue;
    }
    if (name === "className") {
      if (typeof value === "string") {
        props["className"] = value;
      }
      continue;
    }
    if (name === "style") {
      if (typeof value === "object" && value !== null) {
        props["style"] = value;
      }
      continue;
    }
    if (name.startsWith("data-") || name.startsWith("aria-")) {
      props[name] = value === true ? "" : value;
    }
  }
  return props;
}

/**
 * The render escape hatch every wrapper offers.
 *
 * A host that wants to own the DOM writes a function of the component's state and
 * the props to spread instead of letting the wrapper place the component's
 * element. The props are the primitive layer's PartElementProps: the kit's root
 * attributes (ARIA, data-state) and listeners translated to React prop names,
 * plus a ref. The behaviour is still the kit's - the host changes the tag, not
 * the component.
 *
 * Typed as one shape for every component because the tag is the host's choice;
 * PrimitiveState is the documented snapshot a render function reads.
 */
export interface RenderableProps {
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
}
