// The composition surface for `Toggle` on Solid, on the headless primitive.
//
// `ToggleRootPart` creates the instance and publishes it; `ToggleIconPart` and
// `ToggleSurfacePart` read it from context. With no children `ToggleRootPart` renders
// the label and icon props itself, which is the whole component's content.
//
// It replaces the generated file: the generator reads `data-part` from the
// view-based component and emits the old projection layer, and the headless
// surface is hand-written until the generator learns about it (plan W4-41).
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { Show, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { togglePrimitive } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import { isDescriptionContent, renderDescriptionChildren } from "./description-content";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

const parts = createParts(togglePrimitive, {
  root: "button",
  toggle: "button",
  icon: "span",
});

/** Props for the composition root: the component's props, plus children. */
export type ToggleRootPartProps = HeadlessRootPropsOf<typeof togglePrimitive> & {
  icon?: JSX.Element | readonly Child[];
};

/** Whether the toggle was given an icon at all. */
function hasIcon(icon: ToggleRootPartProps["icon"]): boolean {
  if (icon === undefined || icon === null || icon === false) {
    return false;
  }
  return Array.isArray(icon) ? icon.length > 0 : true;
}

/** The content a root renders when the host gives it none. */
function ToggleContent(props: {
  readonly icon: ToggleRootPartProps["icon"];
  readonly label: string | undefined;
}): JSX.Element {
  return (
    <>
      <Show when={hasIcon(props.icon)}>
        <parts.Icon>
          {isDescriptionContent(props.icon)
            ? renderDescriptionChildren(props.icon)
            : (props.icon as JSX.Element)}
        </parts.Icon>
      </Show>
      {props.label ?? ""}
    </>
  );
}

/**
 * The composition root. With children it renders them, so the host places the
 * icon and the words; without them it renders the label and icon props.
 */
export function ToggleRootPart(props: ToggleRootPartProps): JSX.Element {
  const [local, rest] = splitProps(props, ["children", "icon", "label"]);
  return (
    <parts.Root {...rest} label={local.label}>
      {local.children ?? <ToggleContent icon={local.icon} label={local.label} />}
    </parts.Root>
  );
}

/**
 * The toggle's own element under the name the surface publishes. It is the same
 * button `ToggleRootPart` renders, addressed by `data-part="toggle"`.
 */
export const ToggleSurfacePart = parts.Toggle;

/** The icon part, inside a `ToggleRootPart`/`ToggleSurfacePart`. */
export const ToggleIconPart = parts.Icon;
