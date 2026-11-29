// An icon-only button, on the headless kernel.
//
// It is core's icon button: the press machine, the pending state, form submission
// and keyboard activation are the icon-button primitive's, which shares them with
// the button (`./button-core`); `onClick` is canonical here and `onPress` remains
// its alias (derived from the schema, so this wrapper declares no event map).
//
// `children` is React content and lands in the button's content slot, so an
// <Icon> written as JSX ends up inside the button rather than being converted to
// a description. Description children still work and render after the slot.
//
// The markup is the component's own: a wrapper that takes no box
// (`data-slot="icon-button-wrapper"`, display: contents) around a span that is
// the mount point the stylesheet knows (`data-icon-button-host`), around the real
// button. Only the adapter container the old wrapper added is gone.
//
// @experimental - the primitive is new; the shape may change in any minor
// release.

import { createElement, Fragment } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { iconButtonPrimitive } from "@ui-kit/core/primitives/button";
import type { Child, PressDetails } from "@ui-kit/core";
import { hostChannelProps } from "./host-channels";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

interface HostPressDetails {
  readonly event: Event | undefined;
  readonly source: PressDetails["source"];
}

type IconPressHandler = (event: Event | undefined, details: HostPressDetails) => unknown;

function primitivePressHandler(handler: IconPressHandler) {
  return (event: unknown, details: unknown) => {
    // The adapter owns the DOM reading of the opaque transport: the host in
    // DOM land sees the native event in both positions.
    const native = event instanceof Event ? event : undefined;
    return handler(native, { ...(details as PressDetails), event: native });
  };
}

export type IconButtonProps = {
  /** The accessible name. An icon has none of its own. */
  label?: string;
  size?: "sm" | "md" | "lg";
  variant?: "ghost" | "outline" | "secondary";
  /** Whether the button is currently pressed, for a toggle in a toolbar. */
  active?: boolean;
  disabled?: boolean;
  type?: "button" | "submit" | "reset";
  onClick?: IconPressHandler;
  onPress?: IconPressHandler;
  children?: ReactNode | readonly Child[];
  className?: string;
  style?: CSSProperties;
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  ref?: Ref<HTMLDivElement> | { current: unknown } | null;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
};

/**
 * Renders `div[data-slot=icon-button-wrapper] > span[data-icon-button-host] >
 * button[data-slot=button]`.
 *
 * The wrapper's own attributes (size, variant, disabled) are on the div; the
 * name, the size, the material and the pressed state are on the button, because
 * that is the element a screen reader and the stylesheet reach. The button keeps
 * `data-slot="button"`: overwriting it would take the button's styles away from
 * the thing this component is a variant of.
 */
export function IconButton(props: IconButtonProps): ReactElement {
  const {
    label = "",
    size,
    variant,
    active,
    disabled = false,
    type,
    onClick,
    onPress,
    children,
    className,
    style,
    render,
    ref,
    ...data
  } = props;

  const handle = usePrimitive(iconButtonPrimitive, {
    label,
    disabled,
    ...(size === undefined ? {} : { size }),
    ...(variant === undefined ? {} : { variant }),
    ...(active === undefined ? {} : { active }),
    ...(type === undefined ? {} : { type }),
    ...(onClick === undefined ? {} : { onClick: primitivePressHandler(onClick) }),
    ...(onPress === undefined ? {} : { onPress: primitivePressHandler(onPress) }),
  });

  const description = isDescriptionList(children) ? children : undefined;
  const hostChildren = description === undefined ? children : undefined;

  const content = usePart(handle as never, "content", {
    key: "content",
    children: hostChildren,
  });
  const button = usePart(handle as never, "button", {
    children: createElement(
      Fragment,
      null,
      content,
      description === undefined ? null : descriptionNodes(description),
    ),
  });
  const host = usePart(handle as never, "host", { children: button });
  const hostProps = hostChannelProps({
    className,
    style,
    ...data,
  } as Readonly<Record<string, unknown>>);
  // `render` replaces the wrapper wholesale, so it receives the host's own
  // content (the glyph), not a tree the host never asked to render — the same
  // contract the generated wrappers' render path has.
  const rendered = description !== undefined
    ? descriptionNodes(description)
    : hostChildren !== undefined && hostChildren !== null && hostChildren !== false
      ? hostChildren
      : undefined;
  return usePart(
    handle as never,
    "root",
    { ...hostProps, children: render === undefined ? host : rendered, ref },
    render as never,
  ) as ReactElement;
}

IconButton.displayName = "icon-button";

function isDescriptionList(value: unknown): value is readonly Child[] {
  return Array.isArray(value) && value.every(isDescriptionChild);
}

function isDescriptionChild(value: unknown): boolean {
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    value === null ||
    value === undefined ||
    value === false
  ) {
    return true;
  }
  return typeof value === "object" && "tag" in (value as Record<string, unknown>);
}
