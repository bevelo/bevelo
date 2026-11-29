/**
 * @stable
 */
import { createElement, Fragment } from "react";
import type { ReactElement, ReactNode, Ref } from "react";
import { buttonPrimitive } from "@ui-kit/core";
import type { Child, PressDetails } from "@ui-kit/core";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

/**
 * The press handler both names take: the native event, then how the press
 * arrived. `onPress` is the older name and core folds it onto `onClick`, so a
 * host that writes either gets one call per gesture.
 */
interface HostPressDetails {
  readonly event: Event | undefined;
  readonly source: PressDetails["source"];
}

type ButtonPressHandler = (
  event: Event | undefined,
  details: HostPressDetails,
) => unknown;

function primitivePressHandler(handler: ButtonPressHandler) {
  return (event: unknown, details: unknown) => {
    // The adapter owns the DOM reading of the opaque transport: the host in
    // DOM land sees the native event in both positions.
    const native = event instanceof Event ? event : undefined;
    // The return is the press machine's pending signal: swallow it and no
    // promise ever keeps the button busy.
    return handler(native, { ...(details as PressDetails), event: native });
  };
}

/**
 * Props for `Button`.
 *
 * `children` is React content when it is nodes and the description channel when
 * it is a `Child[]`; the two have always been one prop on this component.
 */
export type ButtonProps = {
  disabled?: boolean;
  /** Keeps a disabled button focusable and announced via aria-disabled. */
  focusableWhenDisabled?: boolean;
  /** What a native button does in a form. Defaults to "button". */
  type?: "button" | "submit" | "reset";
  /** The material: five neutral key faces plus two flat styles. */
  variant?: "primary" | "secondary" | "tertiary" | "ghost" | "text";
  /** Text when the host passes no children. */
  label?: string;
  children?: ReactNode | readonly Child[];
  onClick?: ButtonPressHandler;
  onPress?: ButtonPressHandler;
  /** Replace the element; the press contract stays the kit's. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The live element. A ref that names the instance no longer fits a host-owned node. */
  ref?: Ref<HTMLButtonElement> | { current: unknown } | null;
};

/**
 * A button that renders one element, a content slot and the component's ARIA.
 *
 * The wrapper is headless: `buttonPrimitive` owns the machine (idle|pending, the
 * promise that keeps it pending, the error a rejection leaves, the
 * Enter/Space exception for submit/reset) and this file only places elements.
 * `data-slot="content"` is the slot the stylesheet and the reference examples
 * key on; host JSX children land inside it, description children render after
 * it, and `label` is the text when the host passes neither.
 */
export function Button(props: ButtonProps): ReactElement {
  const {
    label = "",
    disabled = false,
    focusableWhenDisabled,
    type,
    variant,
    onClick,
    onPress,
    render,
    ref,
    children,
  } = props;

  const description = isDescriptionList(children) ? children : undefined;
  const hostChildren = description === undefined ? children : undefined;
  const hasHostChildren = hostChildren !== undefined && hostChildren !== null && hostChildren !== false;

  const handle = usePrimitive(buttonPrimitive, {
    disabled,
    ...(focusableWhenDisabled === undefined ? {} : { focusableWhenDisabled }),
    ...(type === undefined ? {} : { type }),
    ...(variant === undefined ? {} : { variant }),
    label,
    ...(onClick === undefined ? {} : { onClick: primitivePressHandler(onClick) }),
    ...(onPress === undefined ? {} : { onPress: primitivePressHandler(onPress) }),
  });

  // The content part is always published by this wrapper's primitive options, so
  // the hook is unconditional; only its children differ.
  const content = usePart(handle as never, "content", {
    key: "content",
    children: hasHostChildren ? hostChildren : undefined,
  });

  // The render escape hatch replaces the whole element, so it gets the content
  // itself rather than a slot element the host never asked to render.
  const rendered =
    description !== undefined
      ? descriptionNodes(description)
      : hasHostChildren
        ? hostChildren
        : label === ""
          ? undefined
          : label;

  const rootChildren = render === undefined
    ? createElement(
      Fragment,
      null,
      content,
      // Description `children` win over `label`, as the component documents.
      // Host nodes live in the slot and never stood in for the label: the old
      // container adapter portalled them into the slot and the component still
      // rendered `label` beside it.
      description !== undefined
        ? descriptionNodes(description)
        : label === ""
          ? null
          : label,
    )
    : rendered;

  return usePart(
    handle as never,
    "root",
    { children: rootChildren, ref },
    render as never,
  ) as ReactElement;
}

// `toChildren` names this component in its refusal message, and the name it has
// always used is the definition's ("button"), not the React export's.
Button.displayName = "button";

/**
 * A button that renders one element, for placement inside a sentence or an inline
 * toolbar.
 *
 * The wrapper `Button` renders a content slot; this surface gives that up for
 * the single node. It takes text and description children, not JSX that needs a
 * slot — anything React can render still lands in the button, there is just no
 * `[data-slot=content]` element around it.
 *
 * The press behaviour is the component's own — the same machine, the same
 * `onClick`/`onPress` alias, the same pending state — because both surfaces use
 * `buttonPrimitive`.
 */
export function InlineButton(props: ButtonProps): ReactNode {
  const {
    label = "",
    disabled = false,
    focusableWhenDisabled,
    type,
    variant,
    onClick,
    onPress,
    render,
    ref,
    children,
  } = props;

  const description = isDescriptionList(children) ? children : undefined;
  const handle = usePrimitive(buttonPrimitive, {
    disabled,
    ...(focusableWhenDisabled === undefined ? {} : { focusableWhenDisabled }),
    ...(type === undefined ? {} : { type }),
    ...(variant === undefined ? {} : { variant }),
    label,
    contentSlot: false,
    ...(onClick === undefined ? {} : { onClick: primitivePressHandler(onClick) }),
    ...(onPress === undefined ? {} : { onPress: primitivePressHandler(onPress) }),
  });

  const content = description !== undefined
    ? descriptionNodes(description)
    : children !== undefined && children !== null && children !== false
      ? children
      : label === ""
        ? undefined
        : label;

  return usePart(handle as never, "root", { children: content, ref }, render as never);
}

InlineButton.displayName = "button-inline";

/**
 * Whether `children` is the description channel (`{ tag, ... }` | string |
 * number | null) rather than React nodes.
 *
 * A React element is an object without a `tag`, which is what tells the two
 * apart; an empty array is the description channel too, so it renders nothing
 * instead of an empty slot child.
 */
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
