// The composition surface for `Breadcrumb`: a root that publishes the instance
// and one component per part the primitive describes. A host that wants the kit's
// whole element uses `Breadcrumb` from its wrapper; this file is for the host that
// places the pieces itself.
//
// The parts read the instance from the adapter's context, so a part is placed by
// the host but driven by the same primitive. A repeated part is addressed by
// position (`index`), which is how a host that maps its own trail picks the
// entry's role; the primitive's `when` decides whether that position has the role
// at all.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { breadcrumbPrimitive } from "@ui-kit/core";
import { createElement } from "react";
import type { ReactNode } from "react";
import { createParts } from "./headless";
import type { HeadlessPartProps } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export interface BreadcrumbRootProps {
  readonly [prop: string]: unknown;
  readonly children?: ReactNode;
}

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
export const BreadcrumbRoot = Object.assign(parts.Root, { displayName: "BreadcrumbRoot" });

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
export function BreadcrumbEllipsis(props: HeadlessPartProps): ReactNode {
  return createElement(parts.Ellipsis, {
    ...props,
    children: props.children ?? "\u2026",
  });
}
