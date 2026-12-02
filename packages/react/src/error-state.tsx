// An error state: what the user sees when a read failed, and the one control that
// can help.
//
// The headless path: `@bevelo/core`'s errorStatePrimitive owns the shared status
// layout, the assertive live region and the retry button's contract. React owns
// the elements, so `className`, `style` and `data-*` reach the outer element and
// the host's icon and actions can be real kit components.
//
// The retry is the primitive's part and its label is the content this wrapper
// gives it; `onRetry` is the schema's own name and the primitive reads the
// current handler on each press. Further `action` nodes are placed after the
// retry in the same action row.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { errorStatePrimitive } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import { createElement, Fragment } from "react";
import type { ReactNode } from "react";
import { hostChannelProps } from "./host-channels";
import type { HostChannels, RenderableProps } from "./host-channels";
import { descriptionNodes, isDescriptionList } from "./describe";
import { usePart, usePrimitive } from "./headless";

/** Everything a host may pass beyond its own channels and `render`. */
interface ErrorStateOwnProps {
  title?: string;
  description?: string;
  /** 1..6; anything else is clamped into the range. */
  headingLevel?: number;
  /** An illustration, hidden from the accessibility tree, or the old description list. */
  icon?: ReactNode | readonly Child[];
  /** The retry button's words; it is rendered whenever a handler is given. */
  retryLabel?: string;
  onRetry?: () => void;
  /** Further controls, after the retry, or the old description list. */
  action?: ReactNode | readonly Child[];
  /** The host's content, between the title and the description. */
  children?: ReactNode;
}

/** Props for `ErrorState`. */
export type ErrorStateProps = ErrorStateOwnProps & HostChannels & RenderableProps;

/** Whether a host content prop is something to render (not "nothing given"). */
function present(value: unknown): boolean {
  return value !== undefined && value !== null && value !== false && value !== "";
}

export function ErrorState(props: ErrorStateProps): ReactNode {
  const { title, description, headingLevel, icon, retryLabel, onRetry, action, children } = props;
  const iconContent = isDescriptionList(icon) ? descriptionNodes(icon) : (icon as ReactNode);
  const actionContent = isDescriptionList(action) ? descriptionNodes(action) : (action as ReactNode);
  const handle = usePrimitive(errorStatePrimitive, {
    ...(title === undefined ? {} : { title }),
    ...(description === undefined ? {} : { description }),
    ...(headingLevel === undefined ? {} : { headingLevel }),
    ...(present(icon) ? { icon: [iconContent] } : {}),
    ...(retryLabel === undefined ? {} : { retryLabel }),
    ...(onRetry === undefined ? {} : { onRetry }),
    ...(present(action) ? { action: [actionContent] } : {}),
  });

  // The primitive renders a content part whenever it is asked for one and
  // keeps the retry's `when` on `onRetry`; the rest of the schema's conditions
  // are this wrapper's. The default copy comes from the primitive.
  const defaults = errorStatePrimitive.defaults;
  const headingText = title ?? defaults.title ?? "";
  const sentenceText = description ?? defaults.description ?? "";
  const retryText = retryLabel ?? defaults.retryLabel ?? "";
  const showIcon = present(icon);
  const showHeading = headingText !== "";
  const showDescription = sentenceText !== "";
  const showRetry = onRetry !== undefined;
  const showAction = showRetry || present(action);

  const iconPart = usePart(handle as never, "icon", { children: iconContent });
  const titlePart = usePart(handle as never, "title", { children: headingText });
  const contentPart = usePart(handle as never, "content", { children });
  const descriptionPart = usePart(handle as never, "description", { children: sentenceText });
  const retry = usePart(handle as never, "retry", { children: retryText });
  const actionPart = usePart(handle as never, "action", {
    children: createElement(Fragment, null, showRetry ? retry : null, actionContent),
  });

  return usePart(
    handle as never,
    "root",
    {
      ...hostChannelProps(props as unknown as Record<string, unknown>),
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

export { ErrorStateRoot, ErrorStateRetry, ErrorStateError } from "./error-state-parts";
export type { ErrorStateRootProps } from "./error-state-parts";
