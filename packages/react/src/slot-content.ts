// The slot-style content helper the wrappers share.
//
// `contentOf` decides which channel a slot-style prop is in. Slot-style props
// (`action`, `footer`, an item's `icon`) accept description children, and the
// ones a host writes as JSX are rendered as React nodes.
// An array of descriptions is not valid React children, so it is rendered through
// describe's own conversion; anything else is already React content.
//
// Internal: not exported from any public subpath.

import type { ReactNode } from "react";
import { isDescriptionChild, isDescriptionList } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import { descriptionNodes } from "./describe";

/** Whether a value is description-shaped rather than React content. */
export function isDescriptionShaped(value: unknown): boolean {
  if (typeof value === "bigint" || typeof value === "boolean") {
    return true;
  }
  if (Array.isArray(value)) {
    return value.every(isDescriptionShaped);
  }
  return isDescriptionChild(value);
}

/** The description channel as a list, when `children` is one. */
export function descriptionChannel(
  children: ReactNode | readonly Child[] | undefined,
): readonly Child[] | undefined {
  if (children === undefined || children === null || children === false) {
    return undefined;
  }
  if (!isDescriptionShaped(children)) {
    return undefined;
  }
  return Array.isArray(children) ? (children as readonly Child[]) : [children as Child];
}

/**
 * A slot-style prop as React content.
 *
 * An array whose entries are all descriptions (the form the core component
 * already accepts) is converted; anything else — an element, a fragment, an
 * array of elements, text — is React's own channel and is returned as it is.
 */
export function contentOf(value: ReactNode | readonly Child[] | undefined): ReactNode {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (isDescriptionList(value)) {
    return descriptionNodes(value);
  }
  return value as ReactNode;
}
