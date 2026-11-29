// A card: a titled surface with a body, header actions and a footer.
//
// The primitive owns the surface, the heading relationship and the hooks a
// stylesheet selects; this wrapper places the host's nodes: `children` in the
// body, `action` in the header's trailing row, `footer` in its own row. Both
// forms still work - a `Child[]` description list a host produces from data, and
// React content a host writes as JSX - because the two channels are told apart by
// shape (see ./instance-ref's contentOf).
//
// The body keeps an inner `data-slot="content"` element: it is part of the
// component's long-standing markup, and the reference stylesheet selects it.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { createElement, Fragment } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { cardPrimitive } from "@ui-kit/core";
import type { Child } from "@ui-kit/core";
import { hostChannelProps } from "./host-channels";
import { usePart, usePrimitive } from "./headless";
import { contentOf } from "./slot-content";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";
import { slotChannel } from "./slot";

/** The props `Card` takes. */
export type CardProps = {
  /** The heading. Empty means the card has no title element (and no group role). */
  title?: string | undefined;
  /** A second line under the heading. */
  description?: string | undefined;
  /** The two sizes the stylesheet has spacing rules for. */
  size?: "sm" | "default" | undefined;
  /** Controls rendered at the header's trailing edge. */
  action?: ReactNode | readonly Child[] | undefined;
  /** The footer's content. An empty value renders no footer. */
  footer?: ReactNode | readonly Child[] | undefined;
  /** The body: React content, or the description list the core prop declares. */
  children?: ReactNode | readonly Child[] | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  ref?: Ref<HTMLElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
};

/**
 * A card as one surface.
 *
 * A titled card is a named group, so a screen reader can enter it by name; an
 * untitled one carries no role, because a nameless group is an announcement with
 * nothing in it.
 */
export function Card(props: CardProps): ReactNode {
  // Each slot is checked before any part is built: a value that mixes channels
  // throws here, naming the prop. A React element in a slot needs a node the
  // component renders, which the render escape hatch does not provide.
  const reactSlots: string[] = [];
  for (const name of ["action", "footer"] as const) {
    const value = props[name];
    if (value === undefined || value === null) {
      continue;
    }
    if (slotChannel(name, value) === "react") {
      reactSlots.push('"' + name + '"');
    }
  }
  if (props.render !== undefined && reactSlots.length > 0) {
    throw new Error(
      "Card: the render escape hatch owns the element, so the " +
        reactSlots.join(", ") +
        " slot has no node to fill. Pass that slot its description children (toChildren), or render the component without its render prop.",
    );
  }
  const record = props as unknown as Record<string, unknown>;
  const handle = usePrimitive(cardPrimitive, {
    title: props.title ?? "",
    description: props.description ?? "",
    size: props.size ?? "default",
    ...(props.action === undefined ? {} : { action: props.action }),
    ...(props.footer === undefined ? {} : { footer: props.footer }),
  });
  const capture = props.ref;
  const title = usePart(handle as never, "title", { children: props.title ?? "" });
  const description = usePart(handle as never, "description", {
    children: props.description ?? "",
  });
  const action = usePart(handle as never, "action", { children: contentOf(props.action) });
  const header = usePart(handle as never, "header", {
    children: createElement(Fragment, null, title, description, action),
  });
  const content = usePart(handle as never, "content", {
    children: createElement(
      "div",
      { key: "slot", "data-slot": "content" },
      contentOf(props.children),
    ),
  });
  const footer = usePart(handle as never, "footer", { children: contentOf(props.footer) });
  return usePart(
    handle as never,
    "root",
    {
      ...hostChannelProps(record),
      ref: capture,
      children: createElement(Fragment, null, header, content, footer),
    },
    props.render as never,
  );
}

export {
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardRoot,
  CardTitle,
} from "./card-parts";
export type { CardRootProps } from "./card-parts";
