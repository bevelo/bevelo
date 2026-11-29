// An empty state: the thing shown where content would be, and nothing arrived.
//
// The headless path: `@ui-kit/core`'s emptyStatePrimitive owns the layout's
// parts, their data attributes and the heading tag the level chooses. React owns
// the elements, so `className`, `style` and `data-*` reach the outer element and
// the host's icon and action can be real kit components.
//
// `children` goes into the content part between the title and the description;
// `icon` and `action` go into the two named regions the view-based component
// used to portal into. The primitive emits no events: an empty state reports
// nothing, and the moment worth announcing is the host's own announcement
// region.
//
// The parts that carry component-owned content are rendered here, because the
// kernel has no content slot (plan W1-14). The composition surface in
// ./empty-state-parts is the host-places-everything path; it does not reproduce
// that content.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { emptyStatePrimitive } from "@ui-kit/core";
import type { Child } from "@ui-kit/core";
import { createElement, Fragment } from "react";
import type { ReactNode } from "react";
import { hostChannelProps } from "./host-channels";
import type { HostChannels, RenderableProps } from "./host-channels";
import { descriptionNodes, isDescriptionList } from "./describe";
import { usePart, usePrimitive } from "./headless";

/** Everything a host may pass beyond its own channels and `render`. */
interface EmptyStateOwnProps {
  title?: string;
  description?: string;
  /** 1..6; anything else is clamped into the range. */
  headingLevel?: number;
  /** An illustration, hidden from the accessibility tree, or the old description list. */
  icon?: ReactNode | readonly Child[];
  /** Buttons and links under the description, or the old description list. */
  action?: ReactNode | readonly Child[];
  /** The host's content, between the title and the description. */
  children?: ReactNode;
}

/** Props for `EmptyState`. */
export type EmptyStateProps = EmptyStateOwnProps & HostChannels & RenderableProps;

/** Whether a host content prop is something to render (not "nothing given"). */
function present(value: unknown): boolean {
  return value !== undefined && value !== null && value !== false && value !== "";
}

export function EmptyState(props: EmptyStateProps): ReactNode {
  const { title, description, headingLevel, icon, action, children } = props;
  const iconContent = isDescriptionList(icon) ? descriptionNodes(icon) : (icon as ReactNode);
  const actionContent = isDescriptionList(action) ? descriptionNodes(action) : (action as ReactNode);
  const handle = usePrimitive(emptyStatePrimitive, {
    ...(title === undefined ? {} : { title }),
    ...(description === undefined ? {} : { description }),
    ...(headingLevel === undefined ? {} : { headingLevel }),
    ...(present(icon) ? { icon: [iconContent] } : {}),
    ...(present(action) ? { action: [actionContent] } : {}),
  });

  // The primitive renders a content part whenever it is asked for one; the
  // schema's conditions (a title that is not empty, content that was given) are
  // this wrapper's. The default copy comes from the primitive.
  const defaults = emptyStatePrimitive.defaults;
  const headingText = title ?? defaults.title ?? "";
  const sentenceText = description ?? defaults.description ?? "";
  const showIcon = present(icon);
  const showHeading = headingText !== "";
  const showDescription = sentenceText !== "";
  const showAction = present(action);

  const iconPart = usePart(handle as never, "icon", { children: iconContent });
  const titlePart = usePart(handle as never, "title", { children: headingText });
  const contentPart = usePart(handle as never, "content", { children });
  const descriptionPart = usePart(handle as never, "description", { children: sentenceText });
  const actionPart = usePart(handle as never, "action", { children: actionContent });

  return usePart(
    handle as never,
    "root",
    {
      ...hostChannelProps(props as unknown as Record<string, unknown>),
      // The view-based component's reading order: icon, title, host content,
      // description, action.
      children: createElement(
        Fragment,
        null,
        showIcon ? iconPart : null,
        showHeading ? titlePart : null,
        contentPart,
        showDescription ? descriptionPart : null,
        showAction ? actionPart : null,
      ),
    },
    props.render as never,
  );
}

export { EmptyStateRoot, EmptyStateIcon, EmptyStateTitle, EmptyStateDescription, EmptyStateAction, EmptyStateEmpty } from "./empty-state-parts";
export type { EmptyStateRootProps } from "./empty-state-parts";
