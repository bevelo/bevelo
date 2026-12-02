// A card: a titled surface with a body, header actions and a footer.
//
// The primitive owns the surface, the heading relationship and the hooks a
// stylesheet selects; this wrapper places the host's nodes: `children` in the
// body, `action` in the header's trailing row, `footer` in its own row. A
// description list (`Child[]`, the form a data-driven host produces) and JSX are
// both accepted, told apart by shape.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import type { JSX } from "solid-js";
import { cardPrimitive } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import { descriptionNodes, hostProps } from "./headless-props";

const CARD_OWNED = ["title", "description", "size", "action", "footer"] as const;

/** The props `Card` takes. */
export interface CardProps {
  /** The heading. Empty means the card has no title element (and no group role). */
  title?: string;
  /** A second line under the heading. */
  description?: string;
  /** The two sizes the stylesheet has spacing rules for. */
  size?: "sm" | "default";
  /** Controls rendered at the header's trailing edge. */
  action?: JSX.Element | readonly Child[];
  /** The footer's content. An empty value renders no footer. */
  footer?: JSX.Element | readonly Child[];
  /** The body. */
  children?: JSX.Element;
  class?: string;
  style?: string | JSX.CSSProperties;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}

/** A node-valued prop as Solid content: a description list, or JSX as it is. */
function contentOf(value: JSX.Element | readonly Child[] | undefined): JSX.Element {
  if (value === undefined) {
    return undefined;
  }
  return Array.isArray(value)
    ? descriptionNodes(value as readonly Child[])
    : (value as JSX.Element);
}

/**
 * A card as one surface. A titled card is a named group; an untitled one carries
 * no role, because a nameless group is an announcement with nothing in it.
 */
export function Card(props: CardProps): JSX.Element {
  const handle = usePrimitive(cardPrimitive, () => ({
    ...(props.title === undefined ? {} : { title: props.title }),
    ...(props.description === undefined ? {} : { description: props.description }),
    ...(props.size === undefined ? {} : { size: props.size }),
    ...(props.action === undefined ? {} : { action: props.action }),
    ...(props.footer === undefined ? {} : { footer: props.footer }),
  }));
  const title = usePart(handle as never, "title", () => ({
    get children() {
      return props.title;
    },
  }));
  const description = usePart(handle as never, "description", () => ({
    get children() {
      return props.description;
    },
  }));
  const action = usePart(handle as never, "action", () => ({
    get children() {
      return contentOf(props.action);
    },
  }));
  const header = usePart(handle as never, "header", () => ({
    children: [title, description, action],
  }));
  // The inner content element is part of the component's long-standing markup
  // (the reference stylesheet selects it), so it stays even when empty. It is
  // created once so a state change does not replace the host's nodes.
  const body = <div data-slot="content">{props.children}</div>;
  const content = usePart(handle as never, "content", () => ({ children: body }));
  const footer = usePart(handle as never, "footer", () => ({
    get children() {
      return contentOf(props.footer);
    },
  }));
  return usePart(handle as never, "root", () => ({
    ...hostProps(props as unknown as Record<string, unknown>, CARD_OWNED),
    children: [header, content, footer],
  }));
}

export {
  CardActionPart,
  CardContentPart,
  CardDescriptionPart,
  CardFooterPart,
  CardRootPart,
  CardTitlePart,
} from "./card-parts";
