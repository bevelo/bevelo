// The Solid adapter for the radio primitive.
//
// The primitive owns the selection, the roving tab stop and the movement model;
// this wrapper owns the DOM: after the primitive has moved its `focus` value it
// focuses the control whose `data-value` matches, converts the host's description
// lists (an indicator, an item's icon) with core's renderer, and binds the hidden
// form carriers' `checked` as a live property.
//
// @stable — follows semver.

import { For, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import type { Child } from "@bevelo/core";
import { radioPrimitive } from "@bevelo/core/primitives/radio";
import { descriptionNodes } from "./description-content";
import type {
  PrimitiveRadioApi,
  PrimitiveRadioItem,
  PrimitiveRadioOptions,
  PrimitiveRadioState,
} from "@bevelo/core/primitives/radio";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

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
   * converted with core's renderer.
   */
  indicator?: readonly Child[];
  /** The radios, in order. */
  items?: readonly PrimitiveRadioItem[];
  /** Form field name; when present each radio renders a hidden radio input. */
  name?: string;
  /** The id of a form elsewhere in the page that the hidden radios join. */
  form?: string;
  /** A row's content inside its label-text part; the item's label when left out. */
  item?: (item: PrimitiveRadioItem, index: number) => JSX.Element;
  /** Receives the group's api (`select`, `setValue`, `value`, ...) while mounted. */
  controller?: Controller<RadioGroupApi>;
  onChange?: ((value: string) => void) | undefined;
  /** Replace the group element. It receives the part's props and state. */
  render?: HeadlessPartRender<PrimitiveRadioState>;
  /** The group element. */
  ref?: unknown;
  id?: string;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type RadioHandle = HeadlessHandle<
  PrimitiveRadioOptions,
  PrimitiveRadioState,
  PrimitiveRadioApi
>;

const OPTION_KEYS = [
  "form",
  "item",
  "controller",
  "value",
  "defaultValue",
  "disabled",
  "readOnly",
  "invalid",
  "orientation",
  "loop",
  "label",
  "indicator",
  "items",
  "name",
  "onChange",
  "render",
] as const;

/** One radio: the row, its control, the mark and the two text slots. */
/** The imperative surface a controller carries: the primitive's api plus `setValue`. */
export type RadioGroupApi = PrimitiveRadioApi & {
  /** Chooses a value the way a click does; null chooses nothing. */
  setValue(value: string | null): void;
};

/** A controller for a `Radio` group: its api, once the group is mounted. */
export function createRadioGroupController(): Controller<RadioGroupApi> {
  return createController<RadioGroupApi>();
}

function RadioRow(props: {
  readonly handle: RadioHandle;
  readonly index: number;
  readonly item: PrimitiveRadioItem;
  readonly indicator: JSX.Element | undefined;
  readonly content: ((item: PrimitiveRadioItem, index: number) => JSX.Element) | undefined;
}): JSX.Element {
  // Accessors, not captured values: `For` keeps a row when the list reorders, so
  // its index and item can change under it.
  const address = {
    get index(): number {
      return props.index;
    },
  };
  const mark = usePart(
    props.handle,
    "indicator",
    () => (props.indicator === undefined ? {} : { children: props.indicator as unknown as JSX.Element }),
    undefined,
    address,
  );
  const control = usePart(props.handle, "radio", () => ({ children: mark }), undefined, address);
  const icon = usePart(
    props.handle,
    "icon",
    () => {
      const icon = props.item.icon;
      if (icon === undefined || icon.length === 0) {
        return {};
      }
      const nodes = descriptionNodes(icon);
      return nodes === undefined ? {} : { children: nodes as unknown as JSX.Element };
    },
    undefined,
    address,
  );
  const text = usePart(
    props.handle,
    "label-text",
    () => ({ children: props.content === undefined ? props.item.label : props.content(props.item, props.index) }),
    undefined,
    address,
  );
  const description = usePart(
    props.handle,
    "description",
    () =>
      props.item.description === undefined || props.item.description === ""
        ? {}
        : { children: props.item.description },
    undefined,
    address,
  );
  return usePart(
    props.handle,
    "label",
    () => ({
      // Every slot is always in the child list (an empty part renders nothing),
      // so the item patches positionally: an icon or description appearing never
      // re-creates the radio and never loses focus.
      children: [control, icon, text, description],
    }),
    undefined,
    address,
  );
}

/** One hidden form carrier, with `checked` bound as a live property. */
function RadioInput(props: {
  readonly handle: RadioHandle;
  readonly index: number;
  readonly form: string | undefined;
}): JSX.Element {
  const address = {
    get index(): number {
      return props.index;
    },
  };
  return usePart<{ checked: boolean }>(
    props.handle,
    "input",
    () => (props.form === undefined ? {} : { form: props.form }),
    (partProps, partState) => (
      <input {...partProps} checked={partState.checked === true} />
    ),
    address,
  );
}

export function Radio(props: RadioProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  // A function, not an object: the adapter reads it inside its update effect, so
  // every prop read here is tracked and a changed option reaches the primitive.
  const options = (): Partial<PrimitiveRadioOptions> => ({
    defaultValue: local.defaultValue ?? "",
    disabled: local.disabled === true,
    readOnly: local.readOnly === true,
    invalid: local.invalid === true,
    orientation: local.orientation ?? "vertical",
    loop: local.loop !== false,
    label: local.label ?? "",
    indicator: local.indicator !== undefined && local.indicator.length > 0,
    items: local.items ?? EMPTY_ITEMS,
    name: local.name ?? "",
    ...(local.value === undefined ? {} : { value: local.value }),
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
  });

  const handle = usePrimitive(radioPrimitive, options);
  const kernel = handle.api as PrimitiveRadioApi;
  useControllerAttach(local.controller, {
    ...kernel,
    setValue: (next: string | null) => kernel.select(next ?? ""),
  });

  const indicator = (): JSX.Element | undefined => {
    const given = local.indicator;
    return given === undefined || given.length === 0 ? undefined : descriptionNodes(given);
  };

  // Built once: the tree is stable across state changes, and `For` follows the
  // item list on its own. Rebuilding the children on every notify would move the
  // focused radio's element.
  const rows = (
    <For each={local.items ?? []}>
      {(item, index) => (
        <RadioRow
          handle={handle}
          index={index()}
          item={item}
          indicator={indicator()}
          content={local.item}
        />
      )}
    </For>
  );

  const inputs = (
    <For each={local.items ?? []}>
      {(_item, index) => <RadioInput handle={handle} index={index()} form={local.form} />}
    </For>
  );

  const content = [rows, inputs];

  return usePart(
    handle,
    "root",
    () => ({
      ...element,
      children: content,
    }),
    local.render,
  );
}
