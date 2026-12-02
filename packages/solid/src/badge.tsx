// A badge: a short status word or count that sits on another surface.
//
// The primitive owns the two hooks a stylesheet selects and the decorative dot;
// this wrapper renders the surface element itself (no container), with the
// host's children or the label inside the content element the component's markup
// has always had.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { Show } from "solid-js";
import type { JSX } from "solid-js";
import { badgePrimitive } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import { hostProps } from "./headless-props";

const BADGE_OWNED = ["label", "variant", "size", "dot"] as const;

/** The props `Badge` takes. */
export interface BadgeProps {
  /** Text when the host passes no children. */
  label?: string;
  variant?: "default" | "secondary" | "destructive" | "outline" | "ghost" | "link";
  size?: "sm" | "md" | "lg";
  /** A leading colour dot, hidden from the accessibility tree. */
  dot?: boolean;
  class?: string;
  style?: string | JSX.CSSProperties;
  children?: JSX.Element;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}

/**
 * A badge as the kit's own element.
 *
 * `label` is used only when no children are given, which keeps `<Badge>3 new</Badge>`
 * and `<Badge label="3 new"/>` equivalent.
 */
export function Badge(props: BadgeProps): JSX.Element {
  const handle = usePrimitive(badgePrimitive, () => ({
    ...(props.label === undefined ? {} : { label: props.label }),
    ...(props.variant === undefined ? {} : { variant: props.variant }),
    ...(props.size === undefined ? {} : { size: props.size }),
    dot: props.dot === true,
  }));
  const dot = usePart(handle as never, "dot", () => ({}));
  // Created once: the function child is cached by its identity, and everything
  // reactive is read inside the JSX it returns.
  const content = (): JSX.Element => (
    <>
      {dot}
      <span data-slot="content">{props.children}</span>
      <Show when={props.children === undefined}>{props.label ?? ""}</Show>
    </>
  );
  return usePart(handle as never, "root", () => ({
    ...hostProps(props as unknown as Record<string, unknown>, BADGE_OWNED),
    children: content,
  }));
}
