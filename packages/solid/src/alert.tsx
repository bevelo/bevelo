// An alert: a message in a bordered surface, which can be dismissed.
//
// The Solid headless path: `@ui-kit/core`'s alertPrimitive owns the role, the
// live region, the dismissal and every part's attributes; Solid owns every
// element, so `class`, `style` and `data-*` land on the alert's root and the
// close button is a real button the host can style.
//
// The component body runs once, so every conditional is a `<Show>` and every
// read of a prop happens inside the JSX expression that uses it. `children` goes
// into the content part; `leading` into the icon part, hidden from the
// accessibility tree; `onDismiss` is forwarded as written and the primitive
// reports it once.
//
// The parts that carry component-owned content — the close button's × — are
// rendered here because the kernel has no content slot (plan W1-14). The
// composition surface in ./alert-parts is the host-places-everything path and
// does not reproduce it.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { Show } from "solid-js";
import type { JSX } from "solid-js";
import { alertPrimitive } from "@ui-kit/core";
import type { AlertVariant } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";

/** The host's own channels: its class spellings, style and data-/aria- attributes. */
function channels(props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const name of Object.keys(props)) {
    if (name === "class" || name === "className" || name === "style") {
      out[name] = props[name];
      continue;
    }
    if (name.startsWith("data-") || name.startsWith("aria-")) {
      out[name] = props[name];
    }
  }
  return out;
}

/** Props for `Alert`. */
export interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  description?: string;
  leading?: JSX.Element;
  dismissible?: boolean;
  closeLabel?: string;
  onDismiss?: () => void;
  children?: JSX.Element;
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
}

/** Whether a host content prop is something to render (not "nothing given"). */
function present(value: unknown): boolean {
  return value !== undefined && value !== null && value !== false && value !== "";
}

const CLOSE_GLYPH = "\u00d7";

export function Alert(props: AlertProps): JSX.Element {
  const handle = usePrimitive(
    alertPrimitive,
    () => ({
      ...(props.variant === undefined ? {} : { variant: props.variant }),
      ...(props.title === undefined ? {} : { title: props.title }),
      ...(props.description === undefined ? {} : { description: props.description }),
      ...(present(props.leading) ? { leading: [props.leading] } : {}),
      dismissible: props.dismissible === true,
      closeLabel: props.closeLabel ?? "Dismiss",
      ...(props.onDismiss === undefined ? {} : { onDismiss: props.onDismiss }),
    }),
  );

  // The primitive renders a content part whenever it is asked for one; the
  // schema's conditions are this wrapper's. Defaults come from the primitive so
  // the copy cannot drift.
  const defaults = alertPrimitive.defaults;
  const headingText = (): string => props.title ?? defaults.title ?? "";
  const sentenceText = (): string => props.description ?? defaults.description ?? "";

  const icon = usePart(handle, "icon", () => ({ children: props.leading }));
  const heading = usePart(handle, "title", () => ({ children: headingText() }));
  const sentence = usePart(handle, "description", () => ({ children: sentenceText() }));
  const content = usePart(handle, "content", () => ({ children: props.children }));
  const close = usePart(handle, "close", () => ({
    children: <span aria-hidden="true">{CLOSE_GLYPH}</span>,
  }));

  return usePart(handle, "root", () => ({
    ...channels(props as unknown as Record<string, unknown>),
    // Reading order is the whole message: icon, headline, sentence, host
    // content, close.
    children: (
      <>
        <Show when={present(props.leading)}>{icon}</Show>
        <Show when={headingText() !== ""}>{heading}</Show>
        <Show when={sentenceText() !== ""}>{sentence}</Show>
        {content}
        <Show when={props.dismissible === true}>{close}</Show>
      </>
    ),
  }));
}
