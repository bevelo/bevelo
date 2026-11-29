// A native select, on the headless kernel — the Solid wrapper the package was
// missing.
//
// The primitive owns the value (controlled or its own), the generated id and the
// `change` listener that reports what the browser produced; Solid owns every
// element. The options are children, so this wrapper renders them — including
// the placeholder prompt, whose rule lives in the primitive
// (`nativeSelectPrompt`) so the browser and the value state cannot disagree
// about which option answers "".
//
// Markup matches the React surface and the view-based component: the frame
// (`native-select-wrapper`), the caption from `labelParts` (with the required
// marker it adds), the real `<select>` and the painted chevron. `class`/
// `className`/`style`/`data-*`/`aria-*` land on the frame.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { For, Show, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { nativeSelectPrimitive, nativeSelectPrompt } from "@ui-kit/core";
import type { NativeSelectOption } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessPartRender } from "./headless";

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
  class?: string | undefined;
  className?: string | undefined;
  style?: JSX.CSSProperties | string | undefined;
  /** Replace the frame's element. It receives the part's props and state. */
  render?: HeadlessPartRender<NativeSelectPartState> | undefined;
  /** The frame element. */
  ref?: unknown | undefined;
} & {
  [key: `data-${string}`]: string | number | boolean | undefined;
  [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OPTION_KEYS = [
  "options",
  "value",
  "defaultValue",
  "label",
  "placeholder",
  "disabled",
  "required",
  "invalid",
  "name",
  "id",
  "describedBy",
  "size",
  "onChange",
  "onValueChange",
  "render",
] as const;

/** The caption: its words and the marker the label producer adds. A component so
 * a changed `label` prop reaches the text node. */
function Caption(props: { label: string; marker: JSX.Element }): JSX.Element {
  return (
    <>
      {props.label}
      {props.marker}
    </>
  );
}

export function NativeSelect(props: NativeSelectProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  const options = (): readonly NativeSelectOption[] => local.options ?? [];
  const label = (): string => local.label ?? "";
  const prompt = (): string | undefined =>
    nativeSelectPrompt({ options: options(), placeholder: local.placeholder ?? "" });

  // A function, not an object: the adapter reads it inside its update effect, so
  // every prop read here is tracked and a changed option reaches the primitive.
  const handle = usePrimitive(nativeSelectPrimitive, () => ({
    options: options(),
    ...(local.value === undefined ? {} : { value: local.value }),
    ...(local.defaultValue === undefined ? {} : { defaultValue: local.defaultValue }),
    label: label(),
    placeholder: local.placeholder ?? "",
    disabled: local.disabled === true,
    required: local.required === true,
    invalid: local.invalid === true,
    name: local.name ?? "",
    ...(local.id === undefined ? {} : { id: local.id }),
    ...(local.describedBy === undefined ? {} : { describedBy: local.describedBy }),
    ...(local.size === undefined ? {} : { size: local.size }),
    // Both names go in; the kernel folds the alias and calls it once.
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onValueChange === undefined ? {} : { onValueChange: local.onValueChange }),
  }));

  // Every part is read unconditionally; `when`-gated parts render nothing.
  const marker = usePart(handle, "required-marker", () => ({ children: "*" }));
  const caption = usePart(handle, "label", () => ({
    children: <Caption label={label()} marker={marker} />,
  }));
  const select = usePart(handle, "select", () => ({
    children: (
      <>
        <Show when={prompt() !== undefined}>
          <option value="" disabled>
            {prompt()}
          </option>
        </Show>
        <For each={options()}>
          {(option) => (
            <option
              value={option.value}
              disabled={option.disabled === true ? true : undefined}
              data-slot="native-select-option"
            >
              {option.label}
            </option>
          )}
        </For>
      </>
    ),
  }));
  const icon = usePart(handle, "icon", () => ({ children: "\u25be" }));

  return usePart<NativeSelectPartState>(
    handle,
    "root",
    () => ({
      ...element,
      children: (
        <>
          <Show when={label() !== ""}>{caption}</Show>
          {select}
          {icon}
        </>
      ),
    }),
    local.render,
  );
}

export { NativeSelectRoot, NativeSelectIcon } from "./native-select-parts";
