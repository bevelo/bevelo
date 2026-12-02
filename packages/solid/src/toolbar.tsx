// The Solid adapter for the toolbar primitive.
//
// The primitive owns the single tab stop, the arrows that move it, the disabled
// inheritance a group passes to its items and the activation report. This wrapper
// places the tree the host described: a button, a link, a text field, a group of
// entries or a separator, at any depth.
//
// Entries are addressed by their own `value` (`scope`), so a nested entry is
// found in the tree rather than through a flattened index; the primitive carries
// a group's disabled flag down to its children itself.
//
// Icons are description lists (`Child[]`).
// A description needs a DOM to become nodes, so a server render keeps the label
// and omits the icon, the same trade the switch's custom mark makes.
//
// @stable — follows semver.

import { For, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import type { ToolbarItem } from "@bevelo/core";
import { toolbarPrimitive } from "@bevelo/core/primitives/toolbar";
import { descriptionNodes } from "./description-content";
import type {
  PrimitiveToolbarApi,
  PrimitiveToolbarOptions,
  PrimitiveToolbarState,
} from "@bevelo/core/primitives/toolbar";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

export type ToolbarProps = {
  /** Which arrow pair moves; also announced to assistive technology. */
  orientation?: "horizontal" | "vertical";
  /** Disables the whole group, not just its look. */
  disabled?: boolean;
  /** Accessible name of the toolbar. */
  label?: string;
  items?: readonly ToolbarItem[];
  /** Reports an activated item. The host owns whatever that action does. */
  onClick?: (value: string) => void;
  /** Replace the toolbar's element. It receives the part's props and state. */
  render?: HeadlessPartRender<PrimitiveToolbarState>;
  /** The toolbar's element. */
  ref?: HTMLElement | ((element: HTMLElement) => void);
  /** Receives the component's api (`focus`, `focusItem`, `trackFocus`, `activeValue`) while mounted. */
  controller?: Controller<ToolbarApi>;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OPTION_KEYS = [
  "orientation",
  "disabled",
  "label",
  "items",
  "onClick",
  "render",
  "ref",
  "controller",
] as const;

type ToolbarPrimitiveHandle = HeadlessHandle<
  PrimitiveToolbarOptions,
  PrimitiveToolbarState,
  PrimitiveToolbarApi
>;

/** The part name an entry's kind renders as. */
function partNameOf(item: ToolbarItem): string {
  switch (item.kind) {
    case "separator":
      return "separator";
    case "group":
      return "group";
    case "input":
      return "input";
    case "link":
      return "link";
    default:
      return "button";
  }
}

/** The entry kinds that take focus and address a roving item. */

/**
 * The children of one entry, built once. A group's nested entries are a `For`
 * built here, not inside the part's factory: the factory is read on every
 * reactive pass, and a tree built there is a fresh, not-yet-inserted tree each
 * time.
 * A `For` is wrapped in an array so usePart passes it through reactively rather
 * than caching it as a function child.
 */
function entryChildren(
  handle: ToolbarPrimitiveHandle,
  item: ToolbarItem,
): JSX.Element | undefined {
  if (item.kind === "group") {
    return [
      <For each={item.items}>
        {(child) => <ToolbarNode handle={handle} item={child} />}
      </For>,
    ] as unknown as JSX.Element;
  }
  if (item.kind === "separator" || item.kind === "input") {
    // A separator is a divider and a field renders no content.
    return undefined;
  }
  const icon = item.icon;
  if (icon === undefined || icon.length === 0) {
    return item.label;
  }
  return [descriptionNodes(icon), item.label] as unknown as JSX.Element;
}

/** One entry, at any depth. */
function ToolbarNode(props: {
  readonly handle: ToolbarPrimitiveHandle;
  readonly item: ToolbarItem;
}): JSX.Element {
  const children = entryChildren(props.handle, props.item);

  return usePart(
    props.handle,
    partNameOf(props.item),
    () => ({
      children,
    }),
    undefined,
    { scope: props.item.value },
  );
}

export function Toolbar(props: ToolbarProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  const options = (): PrimitiveToolbarOptions => ({
    ...(local.orientation === undefined ? {} : { orientation: local.orientation }),
    ...(local.disabled === undefined ? {} : { disabled: local.disabled }),
    ...(local.label === undefined ? {} : { label: local.label }),
    ...(local.items === undefined ? {} : { items: local.items }),
    ...(local.onClick === undefined ? {} : { onClick: local.onClick }),
  });

  const handle = usePrimitive(toolbarPrimitive, options);
  const primitiveApi = handle.api;
  useControllerAttach<ToolbarApi>(local.controller, {
    get activeValue() {
      return primitiveApi.activeValue;
    },
    focusItem: (value) => primitiveApi.focusItem(value),
    trackFocus: (value) => primitiveApi.trackFocus(value),
    focus: () => primitiveApi.focusItem(primitiveApi.activeValue),
  });

  // Built once, for the same reason as the entries: see entryChildren.
  const rows = [
    <For each={local.items ?? []}>
      {(item) => <ToolbarNode handle={handle} item={item} />}
    </For>,
  ];

  return usePart(
    handle,
    "root",
    () => ({
      ...element,
      ref: local.ref,
      children: rows,
    }),
    local.render,
  );
}

/** A toolbar's imperative handle: the primitive's api plus `focus()`. */
export type ToolbarApi = PrimitiveToolbarApi & {
  /** Moves focus to the entry that holds the tab stop. */
  focus(): void;
};

/** A controller for a `Toolbar`: its api, once the toolbar is mounted. */
export function createToolbarController(): Controller<ToolbarApi> {
  return createController<ToolbarApi>();
}
