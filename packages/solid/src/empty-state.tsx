// An empty state: the thing shown where content would be, and nothing arrived.
//
// The Solid headless path: `@bevelo/core`'s emptyStatePrimitive owns the
// layout's parts, their data attributes and the heading tag the level chooses.
// Solid owns the elements, so `class`, `style` and `data-*` reach the outer
// element and the host's icon and action can be real kit components.
//
// `children` goes into the content part between the title and the description;
// `icon` and `action` go into their two named regions.
//
// The parts that carry component-owned content are rendered here because the
// kernel has no content slot; the composition surface in
// ./empty-state-parts does not reproduce it.
//
// @stable — follows semver.

import { Show } from "solid-js";
import type { JSX } from "solid-js";
import { emptyStatePrimitive } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import { hostChannels, isPresent as present } from "./headless-props";

/** Props for `EmptyState`. */
export interface EmptyStateProps {
  title?: string;
  description?: string;
  /** 1..6; anything else is clamped into the range. */
  headingLevel?: number;
  /** An illustration, hidden from the accessibility tree. */
  icon?: JSX.Element;
  /** Buttons and links under the description. */
  action?: JSX.Element;
  /** The host's content, between the title and the description. */
  children?: JSX.Element;
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
}

export function EmptyState(props: EmptyStateProps): JSX.Element {
  const handle = usePrimitive(
    emptyStatePrimitive,
    () => ({
      ...(props.title === undefined ? {} : { title: props.title }),
      ...(props.description === undefined ? {} : { description: props.description }),
      ...(props.headingLevel === undefined ? {} : { headingLevel: props.headingLevel }),
      ...(present(props.icon) ? { icon: [props.icon] } : {}),
      ...(present(props.action) ? { action: [props.action] } : {}),
    }),
  );

  // The primitive renders a content part whenever it is asked for one; the
  // schema's conditions are this wrapper's. The default copy comes from the
  // primitive.
  const defaults = emptyStatePrimitive.defaults;
  const headingText = (): string => props.title ?? defaults.title ?? "";
  const sentenceText = (): string => props.description ?? defaults.description ?? "";

  const iconPart = usePart(handle, "icon", () => ({ children: props.icon }));
  const titlePart = usePart(handle, "title", () => ({ children: headingText() }));
  const contentPart = usePart(handle, "content", () => ({ children: props.children }));
  const descriptionPart = usePart(handle, "description", () => ({ children: sentenceText() }));
  const actionPart = usePart(handle, "action", () => ({ children: props.action }));

  return usePart(handle, "root", () => ({
    ...hostChannels(props as unknown as Record<string, unknown>),
    // Reading order: icon, title, host content,
    // description, action.
    children: (
      <>
        <Show when={present(props.icon)}>{iconPart}</Show>
        <Show when={headingText() !== ""}>{titlePart}</Show>
        {contentPart}
        <Show when={sentenceText() !== ""}>{descriptionPart}</Show>
        <Show when={present(props.action)}>{actionPart}</Show>
      </>
    ),
  }));
}
