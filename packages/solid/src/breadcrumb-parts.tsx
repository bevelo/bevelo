// The composition surface for `Breadcrumb` on Solid: `BreadcrumbRoot` creates the
// instance and provides it; each part renders the element the primitive describes
// for its role, borrowed onto the host's own tag.
//
// A repeated part is addressed by position (`index`), which is how a host that
// maps its own trail picks the entry's role. The primitive's `when` decides
// whether that position has the role at all.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import type { JSX } from "solid-js";
import { breadcrumbPrimitive } from "@bevelo/core";
import { createParts } from "./headless";
import type { HeadlessPartProps } from "./headless";

const parts = createParts(breadcrumbPrimitive, {
  ellipsis: {},
  link: {},
  item: {},
  page: {},
  separator: {},
  text: {},
});

/**
 * The composition root: it creates the instance and renders the element the
 * primitive describes as its root, with the host's children inside it.
 */
export const BreadcrumbRoot = parts.Root;

/** The `item` part: one `<li>` of the trail, addressed by position. */
export const BreadcrumbItem = parts.Item;

/** The `link` part: a followed crumb, addressed by position. */
export const BreadcrumbLink = parts.Link;

/** The `page` part: the current crumb, addressed by position. */
export const BreadcrumbPage = parts.Page;

/** The `text` part: a crumb without a link, addressed by position. */
export const BreadcrumbText = parts.Text;

/** The `separator` part: the decorative divider, addressed by position. */
export const BreadcrumbSeparator = parts.Separator;

/**
 * The `ellipsis` part: the gap marker, announced as nothing.
 *
 * The gap's character is the component's own content, which a slot cannot carry,
 * so it is supplied here unless the host wrote its own.
 */
export function BreadcrumbEllipsis(props: HeadlessPartProps): JSX.Element {
  return parts.Ellipsis({ ...props, children: props.children ?? "\u2026" });
}
