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
// @stable — follows semver.

import { createElement, Fragment, useMemo, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import {
  InputGroupInputContext,
  InputGroupScopeContext,
  NO_INPUT_STATE,
} from "./input-group-scope";
import type { InputGroupInputState, InputGroupScope } from "./input-group-scope";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { buttonPrimitive, isDescriptionList } from "@bevelo/core";
import { inputGroupPrimitive } from "@bevelo/core/primitives/button";
import type { Child } from "@bevelo/core";
import { hostChannelProps } from "./host-channels";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

/** What a group's clear button does: the input inside the group clears its value. */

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
  ref?: Ref<HTMLDivElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
};

/**
 * Renders `div[role=group][data-slot=input-group]` with the addons, the control
 * region and the trailing button the host asked for.
 *
 * `buttonLabel` decides whether there is a trailing button at all: the primitive
 * stops publishing the mount when it is empty, and the button primitive inside it
 * follows. `buttonDisabled` ORs with the group's `disabled`.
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
  const [inputState, setInputStateRaw] = useState<InputGroupInputState>(NO_INPUT_STATE);
  const scope = useMemo<InputGroupScope>(
    () => ({
      current: null,
      // Same-valued reports keep the state, so a commit that reports nothing new does not render again.
      setInputState: (next) =>
        setInputStateRaw((previous) =>
          previous.hasText === next.hasText && previous.disabled === next.disabled ? previous : next,
        ),
    }),
    [],
  );
  const hostChildren =
    description === undefined
      ? createElement(
          InputGroupScopeContext.Provider,
          { value: scope },
          createElement(InputGroupInputContext.Provider, { value: inputState }, children as ReactNode),
        )
      : undefined;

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
  // (or the description children).
  const rendered = description !== undefined ? descriptionNodes(description) : hostChildren;
  // A press on the group's text (an addon, the padding) lands in its field, as a
  // press on a native label does. Presses on the controls themselves keep their own.
  const pressGroupText = (event: ReactMouseEvent<HTMLElement>) => {
    const target = event.target as Element | null;
    if (target?.closest("input, textarea, select, button, a, [contenteditable='true']") != null) {
      return;
    }
    scope.current?.focus();
  };
  return usePart(
    handle as never,
    "root",
    {
      onClick: pressGroupText,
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


