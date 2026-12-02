// A native select, on the headless kernel.
//
// The primitive owns the value (controlled or its own), the generated id and the
// `change` listener that reports what the browser produced; React owns every
// element. The options are children, so this wrapper renders them — including the
// placeholder prompt, whose rule lives in the primitive (`nativeSelectPrompt`) so
// the browser and the value state cannot disagree about which option answers "".
//
// Markup is unchanged: the frame (`native-select-wrapper`), the caption from
// `labelParts` (with the required marker it adds), the real `<select>` and the
// painted chevron. `className`/`style`/`data-*`/`aria-*` land on the frame, which
// is the element the old channels path wrote them onto.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { createElement, Fragment } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { nativeSelectPrimitive, nativeSelectPrompt } from "@bevelo/core";
import type { NativeSelectOption } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

/** The frame's part state, as a render function sees it. */
interface NativeSelectPartState {
  readonly value: string;
  readonly size: "sm" | "default";
  readonly disabled: boolean;
  readonly invalid: boolean;
}

export type NativeSelectProps = {
  options?: readonly NativeSelectOption[] | undefined;
  /** Controlled value. When left out, the select keeps its own copy. */
  value?: string | undefined;
  defaultValue?: string | undefined;
  /** The visible caption; it names the control through label/for. */
  label?: string | undefined;
  /** A prompt shown while nothing is chosen; "" means no prompt option. */
  placeholder?: string | undefined;
  disabled?: boolean | undefined;
  required?: boolean | undefined;
  invalid?: boolean | undefined;
  name?: string | undefined;
  /** The control's id. Pass it for a stable id; generated when absent. */
  id?: string | undefined;
  /** Ids for the description the control points at with aria-describedby. */
  describedBy?: string | undefined;
  size?: "sm" | "default" | undefined;
  onChange?: ((value: string) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: string) => void) | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the frame's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<NativeSelectPartState>, NativeSelectPartState> | undefined;
  /** The frame element. */
  ref?: Ref<HTMLDivElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** One `<option>`: children are content, so the wrapper renders them. */
function optionNode(option: NativeSelectOption): ReactNode {
  return createElement(
    "option",
    {
      key: option.value,
      value: option.value,
      disabled: option.disabled === true ? true : undefined,
      "data-slot": "native-select-option",
    },
    option.label,
  );
}

export function NativeSelect(props: NativeSelectProps): ReactNode {
  const {
    options = [],
    value,
    defaultValue,
    label = "",
    placeholder = "",
    disabled = false,
    required = false,
    invalid = false,
    name = "",
    id,
    describedBy,
    size = "default",
    onChange,
    onValueChange,
    className,
    style,
    render,
    ref,
    ...element
  } = props;

  const handle = usePrimitive(nativeSelectPrimitive, {
    options,
    // Both names go in; the kernel folds the alias onto its canonical name and
    // calls it once, so the host's spelling reaches the same handler.
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    label,
    placeholder,
    disabled,
    required,
    invalid,
    name,
    ...(id === undefined ? {} : { id }),
    ...(describedBy === undefined ? {} : { describedBy }),
    size,
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
  });

  // Every part is read unconditionally: the hooks inside usePart cannot be
  // called conditionally, and a `when`-gated part simply renders null.
  const marker = usePart(handle as never, "required-marker", { children: "*" });
  const labelText = usePart<{ value: string }>(handle as never, "label", {
    children: createElement(Fragment, null, label, marker),
  });
  const prompt = nativeSelectPrompt({ options, placeholder });
  const select = usePart<{ value: string }>(handle as never, "select", {
    children: createElement(
      Fragment,
      null,
      prompt === undefined
        ? null
        : createElement("option", { key: "__prompt", value: "", disabled: true }, prompt),
      options.map(optionNode),
    ),
  });
  const icon = usePart(handle as never, "icon", { children: "\u25be" });

  return usePart<NativeSelectPartState>(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(
        Fragment,
        null,
        // The primitive's `label` part is `when`-gated on the caption's
        // presence, which follows the prop; the same check decides the markup.
        label === "" ? null : labelText,
        select,
        icon,
      ),
    },
    render,
  );
}

NativeSelect.displayName = "native-select";

export { NativeSelectRoot, NativeSelectIcon } from "./native-select-parts";
export type { NativeSelectRootProps } from "./native-select-parts";
