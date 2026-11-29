// An alert: a message in a bordered surface, which can be dismissed.
//
// The headless path: `@ui-kit/core`'s alertPrimitive owns the role, the live
// region, the dismissal and every part's attributes; React owns every element,
// so `className`, `style` and `data-*` land on the alert's root and the close
// button is a real button the host can style.
//
// `children` goes into the content part, below the copy and above the close
// button. `leading` goes into the icon part, which is hidden from the
// accessibility tree: an icon that repeats the headline is noise to a screen
// reader. `onDismiss` is the schema's own name, so it is forwarded as written;
// the primitive reports it once, and a dismissed alert stays hidden.
//
// The parts that carry component-owned content — the close button's × — are
// rendered here, because the kernel has no content slot (plan W1-14). The
// composition surface in ./alert-parts is the host-places-everything path and
// does not reproduce it.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { alertPrimitive } from "@ui-kit/core";
import type { AlertVariant } from "@ui-kit/core";
import { createElement, Fragment } from "react";
import type { ReactNode } from "react";
import { hostChannelProps } from "./host-channels";
import type { HostChannels, RenderableProps } from "./host-channels";
import { usePart, usePrimitive } from "./headless";

/** Everything a host may pass beyond its own channels and `render`. */
interface AlertOwnProps {
  variant?: AlertVariant;
  /** The headline; it is a part of its own so it can be announced first. */
  title?: string;
  /** The sentence under the headline; children is the rich form. */
  description?: string;
  /** An icon or other leading content, hidden from the accessibility tree. */
  leading?: ReactNode;
  /** Renders the close button. Without a handler it still dismisses. */
  dismissible?: boolean;
  /** The close button's accessible name. */
  closeLabel?: string;
  /** Reported once, when the alert leaves. */
  onDismiss?: () => void;
  /** Rich content, placed in the alert's content part. */
  children?: ReactNode;
}

/** Props for `Alert`. */
export type AlertProps = AlertOwnProps & HostChannels & RenderableProps;

const CLOSE_GLYPH = "\u00d7";

/** Whether a host content prop is something to render (not "nothing given"). */
function present(value: ReactNode): boolean {
  return value !== undefined && value !== null && value !== false && value !== "";
}

export function Alert(props: AlertProps): ReactNode {
  const { variant, title, description, leading, dismissible, closeLabel, onDismiss, children } =
    props;
  const handle = usePrimitive(alertPrimitive, {
    ...(variant === undefined ? {} : { variant }),
    ...(title === undefined ? {} : { title }),
    ...(description === undefined ? {} : { description }),
    ...(present(leading) ? { leading: [leading] } : {}),
    dismissible: dismissible === true,
    closeLabel: closeLabel ?? "Dismiss",
    ...(onDismiss === undefined ? {} : { onDismiss }),
  });

  // The primitive renders a content part whenever it is asked for one; the
  // schema's conditions (a title that is not empty, a leading node, a
  // dismissible alert) are this wrapper's, exactly as the view-based component
  // had them. Defaults are read from the primitive so the copy cannot drift.
  const defaults = alertPrimitive.defaults;
  const headingText = title ?? defaults.title ?? "";
  const sentenceText = description ?? defaults.description ?? "";
  const showIcon = present(leading);
  const showHeading = headingText !== "";
  const showDescription = sentenceText !== "";
  const showClose = dismissible === true;

  const icon = usePart(handle as never, "icon", { children: leading });
  const heading = usePart(handle as never, "title", { children: headingText });
  const sentence = usePart(handle as never, "description", { children: sentenceText });
  const content = usePart(handle as never, "content", { children });
  const close = usePart(handle as never, "close", {
    children: createElement("span", { "aria-hidden": "true" }, CLOSE_GLYPH),
  });

  return usePart(
    handle as never,
    "root",
    {
      ...hostChannelProps(props as unknown as Record<string, unknown>),
      // Reading order is the whole message: icon, headline, sentence, host
      // content, close.
      children: createElement(
        Fragment,
        null,
        showIcon ? icon : null,
        showHeading ? heading : null,
        showDescription ? sentence : null,
        content,
        showClose ? close : null,
      ),
    },
    props.render as never,
  );
}

export { AlertRoot, AlertClose, AlertTitle, AlertDescription, AlertIcon } from "./alert-parts";
export type { AlertRootProps } from "./alert-parts";
