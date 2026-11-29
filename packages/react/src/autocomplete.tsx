// The React adapter for the autocomplete primitive.
//
// `autocompletePrimitive` owns the value/text split, the controlled props, the
// filter, the open state, the highlight and every part's attributes; React owns
// every element. The markup is the view-based component's, so a stylesheet built
// against `data-slot="autocomplete"` keeps working:
//
//   div[data-part=root] > label? + input[role=combobox] + button[data-part=trigger]?
//                        + button[data-part=clear]? + div[data-part=popup]
//
// The popup always renders (its id is the input's `aria-controls`) and is
// `hidden` while closed; while open it holds exactly one of the loading status,
// the empty status or the listbox.
//
// What stays here, because the kernel has no element (plan W1-11):
//
// - the field's focus. The primitive bumps `state.focusRequest` when a gesture
//   (clear, the trigger) would have focused the field; this wrapper performs it.
// - closing on `focusout`. Whether the next focused node is still inside the
//   field's box is a DOM question (`Node.contains`), so it is answered here and
//   the primitive is asked to close.
// - the input's live `value`. The headless adapter turns the primitive's `value`
//   attribute into a controlled React prop, and React's controlled-input rule
//   needs a change handler to avoid a read-only warning; this wrapper supplies a
//   no-op one while the primitive's own listener stays on `input`.
//
// @stable — follows semver.

import { Fragment, createElement } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import type { AutocompleteFilter, Child, Description } from "@ui-kit/core";
import { autocompletePrimitive } from "@ui-kit/core/primitives/autocomplete";
import type {
  PrimitiveAutocompleteApi,
  PrimitiveAutocompleteOptions,
} from "@ui-kit/core/primitives/autocomplete";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { descriptionNode } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, PartOptions } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

/** The filter contract, re-exported so a host names its predicate the same way. */
export type { AutocompleteFilter };

/** The root's part state, as a render function sees it. */
export interface AutocompletePartState {
  readonly open: boolean;
  readonly disabled: boolean;
  readonly state: "open" | "closed";
  readonly text: string;
  readonly value: string;
  readonly active: string | undefined;
}

export type AutocompleteProps = {
  /** A present value makes the field's value controlled. */
  value?: string | undefined;
  /** The value before the host controls it. */
  defaultValue?: string | undefined;
  /** A present value makes the field's text controlled. */
  query?: string | undefined;
  /** The suggestions, in the order the host wants them. */
  options?: readonly string[] | undefined;
  /** The field's accessible name. */
  label?: string | undefined;
  /** Renders a visible `<label>` for the field. */
  showLabel?: boolean | undefined;
  /** Renders the trigger button that opens and closes the suggestions. */
  trigger?: boolean | undefined;
  /**
   * Icons for suggestions, keyed by the suggestion's text. A `Child` is the
   * description shape the view-based component took; a React node also renders,
   * which is what a host porting JSX expects.
   */
  optionIcons?: Readonly<Record<string, Child>> | undefined;
  /** Disables typing, opening and selection. */
  disabled?: boolean | undefined;
  /** Shows a loading status instead of suggestions. */
  loading?: boolean | undefined;
  /** Reports a committed value. */
  onChange?: ((value: string) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: string) => void) | undefined;
  /** Reports every keystroke, including text the host controls. */
  onInput?: ((query: string) => void) | undefined;
  /** Older name for `onInput`; folded by the kernel, one call per gesture. */
  onQueryChange?: ((query: string) => void) | undefined;
  /** Overrides the case-insensitive substring match. */
  filter?: AutocompleteFilter | undefined;
  /** Id prefix for the field, popup and listbox. */
  id?: string | undefined;
  /** The adapter's stable id seed; `id` wins when both are given. */
  idSeed?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?:
    | RenderProp<PartElementProps<AutocompletePartState>, AutocompletePartState>
    | undefined;
  /** The root element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`setValue`, `open`, `close`, ...) while mounted. */
  controller?: Controller<PrimitiveAutocompleteApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const noop = (): void => {};

/** Stable empty default: a fresh array on every render would look like a change. */
const NO_OPTIONS: readonly string[] = [];

/** A suggestion's icon: a description, a string, or an already-shaped node. */
function iconNode(icon: Child | ReactNode): ReactNode {
  if (icon === null || icon === undefined || icon === false) {
    return null;
  }
  if (typeof icon === "string" || typeof icon === "number" || typeof icon === "bigint") {
    return icon;
  }
  if (typeof icon === "object" && "tag" in (icon as object)) {
    return descriptionNode(icon as unknown as Description, 0);
  }
  return icon as ReactNode;
}

/** One suggestion row. A component of its own, so the row's hooks are its own. */
function AutocompleteOptionRow(props: {
  readonly handle: HeadlessHandle<PrimitiveAutocompleteOptions, unknown, unknown>;
  readonly index: number;
  readonly option: string;
  readonly icon: Child | ReactNode | undefined;
}): ReactNode {
  const address: PartOptions = { index: props.index };
  const icon = usePart(
    props.handle,
    "option-icon",
    props.icon === undefined ? {} : { children: iconNode(props.icon) },
    undefined,
    address,
  );
  const text = usePart(props.handle, "option-label", { children: props.option }, undefined, address);
  return usePart(
    props.handle,
    "option",
    { children: createElement(Fragment, null, icon, text) },
    undefined,
    address,
  );
}

export function Autocomplete(props: AutocompleteProps): ReactNode {
  const {
    value,
    defaultValue,
    query,
    options = NO_OPTIONS,
    label = "",
    showLabel = false,
    trigger = false,
    optionIcons,
    disabled = false,
    loading = false,
    onChange,
    onValueChange,
    onInput,
    onQueryChange,
    filter,
    id = "",
    idSeed,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const handle = usePrimitive(autocompletePrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    ...(query === undefined ? {} : { query }),
    options,
    label,
    showLabel,
    trigger,
    ...(optionIcons === undefined ? {} : { optionIcons }),
    disabled,
    loading,
    // Both names go in: the kernel folds an alias onto its canonical name and
    // calls it once, so the host's spelling reaches the same handler.
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
    ...(onInput === undefined ? {} : { onInput }),
    ...(onQueryChange === undefined ? {} : { onQueryChange }),
    ...(filter === undefined ? {} : { filter }),
    id,
    ...(idSeed === undefined ? {} : { idSeed }),
  });

  const api = handle.api;
  useControllerAttach(controller, api);
  const visible = api.visible();

  const labelNode = usePart(handle as never, "label", { children: label });
  const input = usePart(handle as never, "input", {
    // React needs a change handler beside a controlled `value`; the primitive's
    // own listener is the `onInput` one.
    onChange: noop,
  });
  const triggerNode = usePart(handle as never, "trigger", {
    children: createElement("span", { "aria-hidden": "true" }, "\u25be"),
  });
  const clearNode = usePart(handle as never, "clear", { children: "\u00d7" });
  const loadingNode = usePart(handle as never, "loading", { children: "Loading" });
  const emptyNode = usePart(handle as never, "empty", { children: "No suggestions" });
  const listbox = usePart(handle as never, "listbox", {
    children: visible.map((option, index) =>
      createElement(AutocompleteOptionRow, {
        key: option + ":" + String(index),
        handle: handle as never,
        index,
        option,
        icon: optionIcons?.[option],
      }),
    ),
  });
  const popup = usePart(handle as never, "popup", {
    children: createElement(Fragment, null, loadingNode, emptyNode, listbox),
  });

  return usePart<AutocompletePartState>(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(Fragment, null, labelNode, input, triggerNode, clearNode, popup),
    },
    render as never,
  );
}

Autocomplete.displayName = "Autocomplete";

/** A controller for an `Autocomplete`: its api, once the field is mounted. */
export function createAutocompleteController(): Controller<PrimitiveAutocompleteApi> {
  return createController<PrimitiveAutocompleteApi>();
}

export {} from "./autocomplete-parts";
