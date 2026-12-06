/**
 * @stable
 *
 * The headless path: the primitive owns the `<label>` attributes and the click
 * guard, React owns the element: a `<label>` with `for`, `data-required`,
 * `data-disabled`, the words as its text and the required marker (aria-hidden)
 * next to them.
 */
import { createElement, Fragment } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { labelPrimitive } from "@bevelo/core";
import { hostElementProps } from "./compound-helpers";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

export type LabelProps = {
  /** The visible words. Never includes the marker: that is added for you. */
  label?: string;
  /** Custom content inside the label element. */
  children?: ReactNode;
  /** The id of the control the label is for. */
  for?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
  /** The label element's own id, for a control's `aria-labelledby`. */
  id?: string;
  /** Replaces the root element with the host's own. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>;
  ref?: Ref<unknown>;
} & Record<`data-${string}`, string | number | boolean | undefined>;

export function Label(props: LabelProps): ReactNode {
  const { label, children, for: controlId, required, disabled, render, ...rest } = props;
  const handle = usePrimitive(labelPrimitive, {
    ...(label === undefined ? {} : { label }),
    ...(controlId === undefined ? {} : { for: controlId }),
    ...(required === undefined ? {} : { required }),
    ...(disabled === undefined ? {} : { disabled }),
  });
  const state = handle.state as { text?: string; marker?: string };

  // Always asked for: the primitive hides the part while the label is optional,
  // so this returns null then. Asking conditionally would break the hook order.
  const marker = usePart(handle as never, "marker", { children: state.marker ?? "*" });
  return usePart<PrimitiveState>(
    handle as never,
    "root",
    {
      ...hostElementProps(rest as Record<string, unknown>),
      children: createElement(Fragment, null, children ?? state.text ?? "", marker),
    },
    render,
  );
}
