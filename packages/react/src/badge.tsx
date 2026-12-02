// A badge: a short status word or count that sits on another surface.
//
// One surface: the primitive renders no DOM, so the element `usePart("root")`
// builds is the slot, and React children and the label go inside it with no
// wrapping container. `InlineBadge` makes a narrower promise (text and
// description children) and renders the same markup.
//
// The dot is the primitive's `dot` part, so it appears exactly when `dot` is
// true and is hidden from the accessibility tree.
//
// @stable — follows semver.

import { createElement, Fragment } from "react";
import type { ReactNode, Ref } from "react";
import { badgePrimitive } from "@bevelo/core";
import type { BadgeVariant, Child } from "@bevelo/core";
import { hostChannelProps } from "./host-channels";
import { usePart, usePrimitive } from "./headless";
import { contentOf } from "./slot-content";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

/**
 * The props a badge takes.
 *
 * `children` is React content (an icon, a link); the same prop still accepts the
 * description list the core component declares, which is rendered through the
 * description map. `label` is used only when no children are given.
 */
export type BadgeProps = {
  label?: string | undefined;
  children?: ReactNode | readonly Child[] | undefined;
  variant?: BadgeVariant | undefined;
  size?: "sm" | "md" | "lg" | undefined;
  /** A leading colour dot, hidden from the accessibility tree. */
  dot?: boolean | undefined;
  className?: string | undefined;
  style?: Readonly<Record<string, string | number>> | undefined;
  /** Replaces the root element; the primitive's attributes and listeners stay. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  ref?: Ref<HTMLElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
};

/** Props for the inline surface, the same schema minus nothing. */
export type InlineBadgeProps = BadgeProps;

function BadgeSurface(props: BadgeProps): ReactNode {
  const record = props as unknown as Record<string, unknown>;
  const label = typeof props.label === "string" ? props.label : "";
  const handle = usePrimitive(badgePrimitive, {
    label,
    ...(props.variant === undefined ? {} : { variant: props.variant }),
    ...(props.size === undefined ? {} : { size: props.size }),
    dot: props.dot === true,
  });
  const capture = props.ref;
  const content = contentOf(props.children);
  const dotPart = usePart(handle as never, "dot", {});
  return usePart(
    handle as never,
    "root",
    {
      ...hostChannelProps(record),
      ref: capture,
      // A fragment, not an array: the children are static, so React does not
      // ask for keys and the part's element is not re-created per render.
      children: createElement(
        Fragment,
        null,
        dotPart,
        // The stylesheet selects the content element, so it stays even when
        // empty.
        createElement("span", { "data-slot": "content" }, content),
        content === undefined && label !== "" ? label : null,
      ),
    },
    props.render as never,
  );
}

/**
 * A badge as the kit's own element.
 *
 * The element is the component's `span`, with its variant and size hooks, so
 * nothing separates the host's `className` from the surface the stylesheet
 * selects.
 */
export function Badge(props: BadgeProps): ReactNode {
  return BadgeSurface(props);
}

Badge.displayName = "Badge";

/**
 * A badge for placement inside a sentence or a compact row.
 *
 * A separate name because the two promises differ even though the markup is
 * the same: this surface takes text and description children, and a host that
 * needs a React element inside the badge writes `Badge` for it.
 */
export function InlineBadge(props: InlineBadgeProps): ReactNode {
  return BadgeSurface(props);
}

InlineBadge.displayName = "InlineBadge";
