// A badge: a short status word or count that sits on another surface.
//
// Two surfaces, one definition. `Badge` is the generated wrapper: it places the
// component's own element inside a container, so it can serve the component's
// content slot (host JSX lands in it through a portal) but it cannot be used
// where a container is invalid — inside a `<p>`, or in a row whose layout counts
// its children.
//
// `InlineBadge` is the answer to that case, and it is the ui-sdk shape rather
// than a second implementation: `usePrimitive` creates the same instance, the
// same machine and the same api, and `usePart("root", ...)` renders the element
// the component describes — with the host's own attributes merged on top. There
// is one node, React owns it, and the component's slot is simply not offered:
// this surface takes text and description children, not JSX.
//
// Two surfaces rather than one option on the wrapper because the difference is
// what the host can put inside, not how it looks. A badge with a React icon in it
// is a `Badge`; a badge inside a sentence is an `InlineBadge`.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { badge } from "@ui-kit/core";
import type { ReactNode } from "react";
import { createReactComponent, hostChannelProps } from "./component";
import type { PropsOfComponent } from "./component";
import { usePart, usePrimitive } from "./primitive";

export const Badge = createReactComponent(badge, { channels: true });

/** Props for `Badge`. */
export type BadgeProps = PropsOfComponent<typeof Badge>;

/**
 * The props the inline badge takes.
 *
 * The same schema, minus anything that would need a slot: `children` is a
 * description list (text and description nodes), which is what the component's
 * own `children` prop already accepts.
 */
export type InlineBadgeProps = BadgeProps;

/**
 * A badge that renders one element, for placement inside a sentence or a
 * compact row.
 *
 * The component's behaviour is untouched — this is the same `badge` definition,
 * and `usePrimitive` gives it the same instance lifetime, the same props
 * handling and the same api. What differs is who creates the element: `usePart`
 * renders the tag the component described instead of the wrapper placing it in a
 * container.
 *
 * The props split in two. Everything the schema declares goes to `usePrimitive`,
 * which is what drives the component; only the host's own channels — `className`,
 * `style`, `data-*`, `aria-*` — reach `usePart`, because `usePart` merges what it
 * is given onto the element as attributes and would otherwise write `dot="true"`
 * onto the span.
 *
 * The trade-off, stated because it is invisible in the markup: a host that needs
 * a React element inside the badge (an icon, a link) uses `Badge`, not this. The
 * slot is where JSX goes, and a slot needs the element the instance created.
 */
export function InlineBadge(props: InlineBadgeProps): ReactNode {
  const handle = usePrimitive(badge, props as never);
  const channels = hostChannelProps(props as unknown as Record<string, unknown>);
  return usePart("root", handle, { ...channels, children: props.children } as never);
}
