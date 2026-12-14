/**
 * @stable
 *
 * The headless path: the primitive owns the `<label>` attributes and the click
 * guard, React owns the element: a `<label>` with `for`, `data-required`,
 * `data-disabled`, the words as its text and the required marker (aria-hidden)
 * next to them.
 */
import { createElement, Fragment, useEffect, useId } from "react";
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

const LABELABLE_TAGS: ReadonlySet<string> = /* @__PURE__ */ new Set([
  "BUTTON",
  "INPUT",
  "METER",
  "OUTPUT",
  "PROGRESS",
  "SELECT",
  "TEXTAREA",
]);

export function Label(props: LabelProps): ReactNode {
  const { label, children, for: controlId, required, disabled, render, ...rest } = props;
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/gu, "");
  const ownId = typeof rest.id === "string" && rest.id !== "" ? rest.id : `bevelo-label-${generatedId}`;
  const handle = usePrimitive(labelPrimitive, {
    ...(label === undefined ? {} : { label }),
    ...(controlId === undefined ? {} : { for: controlId }),
    ...(required === undefined ? {} : { required }),
    ...(disabled === undefined ? {} : { disabled }),
  });
  const state = handle.state as { text?: string; marker?: string };

  // A `for` that names an element the browser cannot label, like a radio group,
  // names it through aria-labelledby, which the label's id answers.
  useEffect(() => {
    if (controlId === undefined || controlId === "") {
      return;
    }
    const target = document.getElementById(controlId);
    if (
      target === null ||
      LABELABLE_TAGS.has(target.tagName) ||
      target.hasAttribute("aria-labelledby") ||
      target.hasAttribute("aria-label")
    ) {
      return;
    }
    target.setAttribute("aria-labelledby", ownId);
    return () => {
      if (target.getAttribute("aria-labelledby") === ownId) {
        target.removeAttribute("aria-labelledby");
      }
    };
  });

  // Always asked for: the primitive hides the part while the label is optional,
  // so this returns null then. Asking conditionally would break the hook order.
  const marker = usePart(handle, "marker", { children: state.marker ?? "*" });
  return usePart<PrimitiveState>(
    handle,
    "root",
    {
      ...hostElementProps(rest as Record<string, unknown>),
      ...(controlId === undefined || controlId === "" ? {} : { id: ownId }),
      children: createElement(Fragment, null, children ?? state.text ?? "", marker),
    },
    render,
  );
}

// The compatibility names for this entry.
export * from "./compat/label";
