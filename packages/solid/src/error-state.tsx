// An error state: what the user sees when a read failed, and the one control that
// can help.
//
// The Solid headless path: `@ui-kit/core`'s errorStatePrimitive owns the shared
// status layout, the assertive live region and the retry button's contract.
// Solid owns the elements, so `class`, `style` and `data-*` reach the outer
// element and the host's icon and actions can be real kit components.
//
// The retry is the primitive's part and this wrapper gives it its label; further
// `action` nodes are placed after it in the same action row. The primitive
// renders the retry only when `onRetry` is given, and reads the current handler
// on each press.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { Show } from "solid-js";
import type { JSX } from "solid-js";
import { errorStatePrimitive } from "@ui-kit/core";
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

/** Props for `ErrorState`. */
export interface ErrorStateProps {
  title?: string;
  description?: string;
  /** 1..6; anything else is clamped into the range. */
  headingLevel?: number;
  /** An illustration, hidden from the accessibility tree. */
  icon?: JSX.Element;
  /** The retry button's words; it is rendered whenever a handler is given. */
  retryLabel?: string;
  onRetry?: () => void;
  /** Further controls, after the retry. */
  action?: JSX.Element;
  /** The host's content, between the title and the description. */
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

export function ErrorState(props: ErrorStateProps): JSX.Element {
  const handle = usePrimitive(
    errorStatePrimitive,
    () => ({
      ...(props.title === undefined ? {} : { title: props.title }),
      ...(props.description === undefined ? {} : { description: props.description }),
      ...(props.headingLevel === undefined ? {} : { headingLevel: props.headingLevel }),
      ...(present(props.icon) ? { icon: [props.icon] } : {}),
      ...(props.retryLabel === undefined ? {} : { retryLabel: props.retryLabel }),
      ...(props.onRetry === undefined ? {} : { onRetry: props.onRetry }),
      ...(present(props.action) ? { action: [props.action] } : {}),
    }),
  );

  // The primitive keeps the retry's own `when`; the rest of the schema's
  // conditions are this wrapper's. The default copy comes from the primitive.
  const defaults = errorStatePrimitive.defaults;
  const headingText = (): string => props.title ?? defaults.title ?? "";
  const sentenceText = (): string => props.description ?? defaults.description ?? "";
  const retryText = (): string => props.retryLabel ?? defaults.retryLabel ?? "";
  const showRetry = (): boolean => props.onRetry !== undefined;
  const showAction = (): boolean => showRetry() || present(props.action);

  const iconPart = usePart(handle, "icon", () => ({ children: props.icon }));
  const titlePart = usePart(handle, "title", () => ({ children: headingText() }));
  const contentPart = usePart(handle, "content", () => ({ children: props.children }));
  const descriptionPart = usePart(handle, "description", () => ({ children: sentenceText() }));
  const retry = usePart(handle, "retry", () => ({ children: retryText() }));
  const actionPart = usePart(handle, "action", () => ({
    children: (
      <>
        <Show when={showRetry()}>{retry}</Show>
        {props.action}
      </>
    ),
  }));

  return usePart(handle, "root", () => ({
    ...channels(props as unknown as Record<string, unknown>),
    children: (
      <>
        <Show when={present(props.icon)}>{iconPart}</Show>
        <Show when={headingText() !== ""}>{titlePart}</Show>
        {contentPart}
        <Show when={sentenceText() !== ""}>{descriptionPart}</Show>
        <Show when={showAction()}>{actionPart}</Show>
      </>
    ),
  }));
}
