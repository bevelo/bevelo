// An input group, on the headless kernel.
//
// `children` is the control itself, placed in the group's content part, so a
// React <Input>, <NativeSelect> or <Textarea> sits between the addons. The
// trailing button is a second primitive instance — the real button — mounted into
// the `button` part's element, so its press, pending state and form type are the
// button's own. `onButtonClick` is that button's `onClick`, not a second event
// path.
//
// The markup is the component's own: a named group around
// `[data-slot=input-group-control]` (no box, so the host's control lays out as a
// direct child of the group), the optional addon spans, and the optional
// `[data-slot=input-group-button]` mount.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { createElement, Fragment } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { buttonPrimitive } from "@ui-kit/core";
import { inputGroupPrimitive } from "@ui-kit/core/primitives/button";
import type { Child } from "@ui-kit/core";
import { hostChannelProps } from "./host-channels";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

export type InputGroupProps = {
  /** Text before the control (a currency sign, a scheme). */
  addonStart?: string;
  /** Text after the control and before the button. */
  addonEnd?: string;
  /** The trailing button's words; no button is rendered when empty. */
  buttonLabel?: string;
  buttonDisabled?: boolean;
  /** The group's accessible name, when the control inside has none. */
  label?: string;
  disabled?: boolean;
  invalid?: boolean;
  /** The host's control, placed in the content part. */
  children?: ReactNode | readonly Child[];
  /** The trailing button's press. */
  onButtonClick?: (event: Event | undefined) => void;
  className?: string;
  style?: CSSProperties;
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  ref?: Ref<HTMLDivElement> | { current: unknown } | null;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
};

/**
 * Renders `div[role=group][data-slot=input-group]` with the addons, the control
 * region and the trailing button the host asked for.
 *
 * `buttonLabel` decides whether there is a trailing button at all: the primitive
 * stops publishing the mount when it is empty, and the button primitive inside it
 * follows. `buttonDisabled` ORs with the group's `disabled`, which is what the
 * component did when it hosted the button itself.
 */
export function InputGroup(props: InputGroupProps): ReactElement {
  const {
    addonStart = "",
    addonEnd = "",
    buttonLabel = "",
    buttonDisabled = false,
    label = "",
    disabled = false,
    invalid = false,
    children,
    onButtonClick,
    className,
    style,
    render,
    ref,
    ...data
  } = props;

  const description = isDescriptionList(children) ? children : undefined;
  const hostChildren = description === undefined ? children : undefined;

  const handle = usePrimitive(inputGroupPrimitive, {
    addonStart,
    addonEnd,
    buttonLabel,
    buttonDisabled,
    label,
    disabled,
    invalid,
  });
  const buttonHandle = usePrimitive(buttonPrimitive, {
    disabled: buttonDisabled || disabled,
    label: buttonLabel,
    contentSlot: false,
    ...(onButtonClick === undefined
      ? {}
      : {
          onClick: (event: unknown) =>
            onButtonClick(event instanceof Event ? event : undefined),
        }),
  });

  const content = usePart(handle as never, "content", {
    key: "content",
    children: hostChildren,
  });
  const control = usePart(handle as never, "control", {
    children: createElement(
      Fragment,
      null,
      content,
      description === undefined ? null : descriptionNodes(description),
    ),
  });
  const addonStartPart = usePart(handle as never, "addon-start", { children: addonStart });
  const addonEndPart = usePart(handle as never, "addon-end", { children: addonEnd });
  const button = usePart(buttonHandle as never, "root", {
    children: buttonLabel === "" ? undefined : buttonLabel,
  });
  const buttonMount = usePart(handle as never, "button", { children: button });

  const hostProps = hostChannelProps({
    className,
    style,
    ...data,
  } as Readonly<Record<string, unknown>>);

  // `render` replaces the group wholesale, so it receives the host's control
  // (or the description children), as the generated wrappers' render path did.
  const rendered = description !== undefined
    ? descriptionNodes(description)
    : hostChildren !== undefined && hostChildren !== null && hostChildren !== false
      ? hostChildren
      : undefined;
  return usePart(
    handle as never,
    "root",
    {
      ...hostProps,
      children: render === undefined
        ? createElement(Fragment, null, addonStartPart, control, addonEndPart, buttonMount)
        : rendered,
      ref,
    },
    render as never,
  ) as ReactElement;
}

InputGroup.displayName = "input-group";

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
