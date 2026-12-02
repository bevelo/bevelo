/**
 * @stable
 *
 * The headless path: the primitive owns the `<label>` attributes and the click
 * guard, React owns the element. The markup is the one the view-based wrapper
 * rendered — a `<label>` with `for`, `data-required`, `data-disabled`, the words
 * as its text and the required marker (aria-hidden) next to them — minus the
 * adapter's container `<div>`, which a headless wrapper does not need.
 */
import { createElement, Fragment } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { labelPrimitive } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

export type LabelProps = {
  /** The visible words. Never includes the marker: that is added for you. */
  label?: string;
  /** Custom content inside the label element. */
  children?: ReactNode;
  /** The id of the control the label is for. */
  for?: string;
  /** HTML attribute alias for `for`. */
  htmlFor?: string;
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

/** The host's own props, with the ARIA/data conventions the kit documents. */
function hostProps(props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined) {
      continue;
    }
    if (name.startsWith("data-")) {
      if (value === false) {
        continue;
      }
      out[name] = value === true ? "" : value;
      continue;
    }
    if (name.startsWith("aria-")) {
      out[name] = value === true ? "true" : value === false ? "false" : value;
      continue;
    }
    out[name] = value;
  }
  return out;
}

export function Label(props: LabelProps): ReactNode {
  const { label, children, for: controlId, htmlFor, required, disabled, render, ...rest } = props;
  const resolvedFor = htmlFor ?? controlId;
  const handle = usePrimitive(labelPrimitive, {
    ...(label === undefined ? {} : { label }),
    ...(resolvedFor === undefined ? {} : { for: resolvedFor }),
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
      ...hostProps(rest as Record<string, unknown>),
      children: createElement(Fragment, null, children ?? state.text ?? "", marker),
    },
    render,
  );
}
