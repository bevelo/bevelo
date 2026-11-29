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
import { isServer } from "solid-js/web";
import { createElement as createDescription } from "@ui-kit/core";
import type { Child, Description } from "@ui-kit/core";
import { radioPrimitive } from "@ui-kit/core/primitives/radio";
import type {
  PrimitiveRadioApi,
  PrimitiveRadioItem,
  PrimitiveRadioOptions,
  PrimitiveRadioState,
} from "@ui-kit/core/primitives/radio";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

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
   * converted with core's renderer, the way the view-based component rendered it.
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
  "onValueChange",
  "render",
] as const;

/** Trailing description children as DOM nodes, or undefined on the server. */
function descriptionNodes(children: readonly Child[]): Node[] | undefined {
  if (isServer) {
    return undefined;
  }
  const nodes: Node[] = [];
  for (const child of children) {
    if (typeof child === "string" || typeof child === "number") {
      nodes.push(document.createTextNode(String(child)));
      continue;
    }
    if (child !== null && typeof child === "object" && "tag" in child) {
      nodes.push(createDescription(child as Description));
    }
  }
  return nodes;
}

/** One radio: the row, its control, the mark and the two text slots. */
function RadioRow(props: {
  readonly handle: RadioHandle;
  readonly index: number;
  readonly item: PrimitiveRadioItem;
  readonly indicator: Node[] | undefined;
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
    () => ({ children: props.item.label }),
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
function RadioInput(props: { readonly handle: RadioHandle; readonly index: number }): JSX.Element {
  const address = {
    get index(): number {
      return props.index;
    },
  };
  return usePart<{ checked: boolean }>(
    props.handle,
    "input",
    {},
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
    ...(local.onValueChange === undefined ? {} : { onValueChange: local.onValueChange }),
  });

  const handle = usePrimitive(radioPrimitive, options);

  const indicator = (): Node[] | undefined => {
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
        />
      )}
    </For>
  );

  const inputs = (
    <For each={local.items ?? []}>
      {(_item, index) => <RadioInput handle={handle} index={index()} />}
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
