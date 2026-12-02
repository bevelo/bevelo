// An icon as a Solid node: the icon set is description data, and Solid can put a
// serialised description into an element with `innerHTML`.
//
// The markup is the set's own static data (never host or user text), which is why
// writing it as HTML is safe here.
//
// @stable — follows semver.
import { icon } from "@bevelo/icons";
import type { IconName, IconOptions } from "@bevelo/icons";
import { toMarkup } from "@bevelo/core";
import type { JSX } from "solid-js";

export interface IconProps extends Omit<IconOptions, "label"> {
  name: IconName;
  /** A label turns the icon into an image with a name; without one it is decorative. */
  label?: string;
  class?: string;
}

export function Icon(props: IconProps): JSX.Element {
  const markup = (): string =>
    toMarkup(
      icon(props.name, {
        ...(props.size === undefined ? {} : { size: props.size }),
        ...(props.strokeWidth === undefined ? {} : { strokeWidth: props.strokeWidth }),
        ...(props.label === undefined ? {} : { label: props.label }),
      }),
    );
  return (
    <span
      data-icon={props.name}
      class={props.class}
      style={{ display: "inline-flex", "line-height": 0 }}
      innerHTML={markup()}
    />
  );
}
