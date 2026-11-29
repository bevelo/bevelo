/**
 * @stable
 */
import {
  Fragment,
  createElement,
} from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { radioPrimitive } from "@ui-kit/core/primitives/radio";
import type {
  PrimitiveRadioApi,
  PrimitiveRadioItem,
  PrimitiveRadioOptions,
  PrimitiveRadioState,
} from "@ui-kit/core/primitives/radio";
import type { Child } from "@ui-kit/core";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

// The headless path for a radio group.
//
// The primitive owns the selection, the roving tab stop and the movement model
// (arrows move and select, Home/End move focus only, Space selects the tab stop).
// It writes the tabindex on every control itself, so the roving engine and the
// renderer cannot disagree.
//
// What stays here is the DOM the kernel cannot have: after the primitive has
// moved its `focus` value, this wrapper focuses the control whose `data-value`
// matches. It also converts the host's description lists (a `@ui-kit/icons`
// indicator, an item's icon) and binds the hidden form carriers' `checked` live,
// because React reads `checked` as initial state.

/**
 * `onChange` is the canonical schema name; the kit's older `onValueChange` still
 * works as an alias. The kernel folds the alias, so a host writes either name and
 * gets one call per gesture.
 */
// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_ITEMS: readonly never[] = [];

export type RadioProps = {
  /** Controlled selection. Left out, the group keeps its own. */
  value?: string | undefined;
  /** The selection an uncontrolled group starts with. */
  defaultValue?: string;
  disabled?: boolean;
  /** Refuses every selection change while leaving focus movement intact. */
  readOnly?: boolean;
  /** Marks the group invalid for stylesheets and assistive technology. */
  invalid?: boolean;
  orientation?: "horizontal" | "vertical";
  /** Whether the arrows wrap at the ends or stop there. */
  loop?: boolean;
  /** Accessible name of the group. */
  label?: string;
  /**
   * Custom content for the drawn mark, replacing the shape the stylesheet draws
   * for every radio. A `Child[]` (the description list an icon returns) is
   * converted the way the view-based component rendered it.
   */
  indicator?: readonly Child[];
  /** The radios, in order. */
  items?: readonly PrimitiveRadioItem[];
  /** Form field name; when present each radio renders a hidden radio input. */
  name?: string;
  onChange?: ((value: string) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: string) => void) | undefined;
  /** Replace the group element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The group element. */
  ref?: Ref<HTMLElement> | { current: HTMLElement | null } | null;
  id?: string;
  className?: string;
  style?: CSSProperties;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type RadioHandle = HeadlessHandle<PrimitiveRadioOptions, PrimitiveRadioState, PrimitiveRadioApi>;

const noop = (): void => {};

/** The primitive options for a props object, controlled names only when given. */
function radioOptions(props: RadioProps, indicator: boolean): Partial<PrimitiveRadioOptions> {
  return {
    defaultValue: props.defaultValue ?? "",
    disabled: props.disabled === true,
    readOnly: props.readOnly === true,
    invalid: props.invalid === true,
    orientation: props.orientation ?? "vertical",
    loop: props.loop !== false,
    label: props.label ?? "",
    indicator,
    items: props.items ?? EMPTY_ITEMS,
    name: props.name ?? "",
    ...(props.value === undefined ? {} : { value: props.value }),
    ...(props.onChange === undefined ? {} : { onChange: props.onChange }),
    ...(props.onValueChange === undefined ? {} : { onValueChange: props.onValueChange }),
  };
}

/** One radio: the row, its control, the mark and the two text slots. */
function RadioRow(props: {
  readonly handle: RadioHandle;
  readonly index: number;
  readonly item: PrimitiveRadioItem;
  readonly indicator: ReactNode | undefined;
}): ReactNode {
  const { handle, index, item, indicator } = props;
  const address = { index };
  const mark = usePart(
    handle,
    "indicator",
    indicator === undefined ? {} : { children: indicator },
    undefined,
    address,
  );
  const control = usePart(handle, "radio", { children: mark }, undefined, address);
  // Every hook is called unconditionally: the slots are `when`-gated in the
  // primitive, and a value that appears later must not change the hook order.
  const icon = usePart(
    handle,
    "icon",
    item.icon === undefined || item.icon.length === 0
      ? {}
      : { children: descriptionNodes(item.icon) },
    undefined,
    address,
  );
  const text = usePart(handle, "label-text", { children: item.label }, undefined, address);
  const description = usePart(
    handle,
    "description",
    item.description === undefined || item.description === ""
      ? {}
      : { children: item.description },
    undefined,
    address,
  );
  return usePart(
    handle,
    "label",
    {
      // Every slot is always in the child list (null when unused), so the item
      // patches positionally: an icon or description appearing never re-creates
      // the radio and never loses focus.
      children: createElement(Fragment, null, control, icon, text, description),
    },
    undefined,
    address,
  );
}

/** One hidden form carrier, with `checked` bound live for React. */
function RadioInput(props: { readonly handle: RadioHandle; readonly index: number }): ReactNode {
  return usePart<{ checked: boolean }>(
    props.handle,
    "input",
    {},
    (partProps, partState) => {
      // React treats `checked` as live state and the kernel's attribute as
      // initial state, so the translated `defaultChecked` is dropped and the
      // live value bound. A hidden field needs a change handler to be
      // controlled, and this one has nothing to do.
      const { defaultChecked: _initial, ...rest } = partProps as Record<string, unknown>;
      return createElement("input", {
        ...rest,
        checked: partState.checked === true,
        onChange: noop,
      });
    },
    { index: props.index },
  );
}

export function Radio(props: RadioProps): ReactElement {
  const {
    value: _value,
    defaultValue: _defaultValue,
    disabled = false,
    readOnly: _readOnly,
    invalid: _invalid,
    orientation: _orientation,
    loop: _loop,
    label: _label,
    indicator = [],
    items = [],
    name: _name,
    onChange: _onChange,
    onValueChange: _onValueChange,
    render,
    ref: hostRef,
    ...element
  } = props;

  const handle = usePrimitive(radioPrimitive, radioOptions(props, indicator.length > 0));

  const content = indicator.length > 0 ? descriptionNodes(indicator) : undefined;
  const rows = items.map((item, index) =>
    createElement(RadioRow, {
      key: item.value,
      handle: handle as unknown as RadioHandle,
      index,
      item,
      indicator: content,
    }),
  );
  const inputs = items.map((item, index) =>
    createElement(RadioInput, {
      key: "input:" + item.value,
      handle: handle as unknown as RadioHandle,
      index,
    }),
  );

  return usePart(
    handle,
    "root",
    {
      ...element,
      ...(hostRef === undefined ? {} : { ref: hostRef }),
      children: createElement(Fragment, null, ...rows, ...inputs),
    },
    render as never,
  ) as ReactElement;
}

Radio.displayName = "radio";

export { RadioRoot, RadioIndicator, RadioSurface, RadioLabel, RadioGroupPart } from "./radio-parts";
export type { RadioRootProps } from "./radio-parts";
