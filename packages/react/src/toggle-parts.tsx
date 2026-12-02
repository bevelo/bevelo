// The composition surface for `Toggle`, on the headless primitive.
//
// `ToggleRootPart` creates the instance and publishes it; `ToggleIconPart` and
// `ToggleSurfacePart` read it from context. A host that places the parts itself owns
// the elements, so the root's content is the host's: with no children,
// `ToggleRootPart` renders the label and icon props itself, the same content the
// whole `Toggle` wrapper renders.
//
// It replaces the generated file: the generator reads `data-part` from the
// view-based component and emits the old primitive layer, and the headless
// surface is hand-written until the generator learns about it (plan W4-41).
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { createElement, type ReactNode } from "react";
import { isDescriptionChild, togglePrimitive } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";
import { descriptionNodes } from "./describe";

const parts = createParts(togglePrimitive, {
  root: "button",
  toggle: "button",
  icon: "span",
});

/** Props for the composition root: the component's props, plus children. */
export type ToggleRootPartProps = HeadlessRootPropsOf<typeof togglePrimitive> & {
  readonly icon?: ReactNode | readonly Child[];
};

/** Whether a value is a description child rather than React content. */
/** The icon as React content, from either of the two channels. */
function iconContent(icon: unknown): ReactNode {
  if (icon === undefined || icon === null || icon === false) {
    return undefined;
  }
  const list: readonly unknown[] = Array.isArray(icon) ? icon : [icon];
  if (!list.every(isDescriptionChild)) {
    return icon as ReactNode;
  }
  return descriptionNodes(list as readonly Child[]);
}

/** The content a root renders when the host gives it none. */
function ToggleContent(props: { readonly icon: unknown; readonly label: unknown }): ReactNode {
  const icon = props.icon;
  const showIcon = Array.isArray(icon)
    ? icon.length > 0
    : icon !== undefined && icon !== null && icon !== false;
  return (
    <>
      {showIcon ? createElement(parts.Icon, { children: iconContent(icon) }) : null}
      {typeof props.label === "string" ? props.label : ""}
    </>
  );
}

/**
 * The composition root. With children it renders them, so the host places the
 * icon and the words; without them it renders the label and icon props, which is
 * the whole component's content.
 */
export function ToggleRootPart(props: ToggleRootPartProps): ReactNode {
  const { children, icon, label, ...rest } = props;
  return createElement(parts.Root, {
    ...rest,
    ...(typeof label === "string" ? { label } : {}),
    children:
      children !== undefined
        ? children
        : createElement(ToggleContent, { icon, label }),
  });
}

ToggleRootPart.displayName = "ToggleRootPart";

/**
 * The toggle's own element under the name the surface publishes. It is the same
 * button `ToggleRootPart` renders, addressed by `data-part="toggle"`.
 */
export const ToggleSurfacePart = parts.Toggle;

/** The icon part, inside a `ToggleRootPart`/`ToggleSurfacePart`. */
export const ToggleIconPart = parts.Icon;
