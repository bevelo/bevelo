// The slot-style content helper the migrated wrappers share.
//
// `contentOf` decides which channel a slot-style prop is in. The wrappers that
// took description children before (`action`, `footer`, an item's `icon`) still
// accept them, and the ones a host writes as JSX are rendered as React nodes.
// An array of descriptions is not valid React children, so it is rendered through
// describe's own conversion; anything else is already React content.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import type { ReactNode } from "react";
import type { Child } from "@ui-kit/core";
import { descriptionNodes } from "./describe";

/** A description tree, as far as the slot-style props are concerned. */
function isDescriptionChild(value: unknown): value is Child {
  if (value === null || value === undefined || value === false) {
    return true;
  }
  if (typeof value === "string" || typeof value === "number") {
    return true;
  }
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { tag?: unknown }).tag === "string"
  );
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
  if (Array.isArray(value) && (value as readonly unknown[]).every(isDescriptionChild)) {
    return descriptionNodes(value as readonly Child[]);
  }
  return value as ReactNode;
}
