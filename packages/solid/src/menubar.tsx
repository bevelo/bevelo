// The Solid adapter for the menubar primitive.
//
// The primitive owns the roving tab stop, the arrows (wrapping), Home/End,
// Enter/Space reporting an open request, Escape reporting a close request and
// every attribute. This wrapper places the row and one button per item; the only
// DOM work it adds is focusing the item the primitive's tab stop names after a
// keyboard move.
//
// Items are addressed by their own `value` (`scope`), not by position: a Solid
// row survives a reorder, so a captured index would name the wrong button after
// the host reordered its items.
//
// `ref` receives the bar's root element. The imperative `api.focusItem` is
// reached through the `controller` prop (see `createMenubarController`), so a
// host shortcut can move focus without holding a handle.
//
// @stable — follows semver.

import { For, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import type { MenubarItem } from "@ui-kit/core";
import { menubarPrimitive } from "@ui-kit/core/primitives/menubar";
import type {
  PrimitiveMenubarApi,
  PrimitiveMenubarOptions,
  PrimitiveMenubarState,
} from "@ui-kit/core/primitives/menubar";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";
import { useRovingFocus } from "./roving-focus";

export type MenubarProps = {
  /** Accessible name of the bar. */
  label?: string;
  items?: readonly MenubarItem[];
  /**
   * The value of the menu the host has open, if any. The bar reports intent but
   * never owns the popup, so this is read, not written.
   */
  expanded?: string;
  /** Reports a request to open a menu. */
  onMenuOpen?: (value: string) => void;
  /** Reports Escape, even when `expanded` is empty. */
  onMenuClose?: () => void;
  /** Replace the bar's element. It receives the part's props and state. */
  render?: HeadlessPartRender<PrimitiveMenubarState>;
  /** The bar's root element. */
  ref?: HTMLElement | ((element: HTMLElement) => void);
  /** Receives `focusItem()` and the rest of the bar's api while mounted. */
  controller?: Controller<PrimitiveMenubarApi>;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OPTION_KEYS = [
  "label",
  "items",
  "expanded",
  "onMenuOpen",
  "onMenuClose",
  "render",
  "ref",
  "controller",
] as const;

type MenubarPrimitiveHandle = HeadlessHandle<
  PrimitiveMenubarOptions,
  PrimitiveMenubarState,
  PrimitiveMenubarApi
>;

/** One menu button. */
function MenubarItemNode(props: {
  readonly handle: MenubarPrimitiveHandle;
  readonly item: MenubarItem;
  readonly refFor: (value: string) => (node: HTMLElement | null) => void;
}): JSX.Element {
  return usePart(
    props.handle,
    "menu-trigger",
    () => ({
      ref: props.refFor(props.item.value),
      children: props.item.label,
    }),
    undefined,
    { scope: props.item.value },
  );
}

export function Menubar(props: MenubarProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  // A function: the adapter reads it inside its update effect, so every prop read
  // here is tracked and a changed option reaches the primitive.
  const options = (): PrimitiveMenubarOptions => ({
    ...(local.label === undefined ? {} : { label: local.label }),
    ...(local.items === undefined ? {} : { items: local.items }),
    ...(local.expanded === undefined ? {} : { expanded: local.expanded }),
    ...(local.onMenuOpen === undefined ? {} : { onMenuOpen: local.onMenuOpen }),
    ...(local.onMenuClose === undefined ? {} : { onMenuClose: local.onMenuClose }),
  });

  const handle = usePrimitive(menubarPrimitive, options);
  const state = (): PrimitiveMenubarState => handle.state() as unknown as PrimitiveMenubarState;
  useControllerAttach(local.controller, handle.api);
  const roving = useRovingFocus(() => state().focusRequest, () => state().activeValue);

  // Built once: the factory below is read on every reactive pass, and a row tree
  // built inside it would be a fresh, not-yet-inserted tree on each read, with its
  // ref callbacks overwriting the live elements in the focus map. It is wrapped in
  // an array because usePart caches a function child by identity; an array passes
  // the same For through reactively, so a changed item list still re-renders.
  const rows = [
    <For each={local.items ?? []}>
      {(item) => <MenubarItemNode handle={handle} item={item} refFor={roving.refFor} />}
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

/** A controller for a `Menubar`: its api (`focusItem`, ...), once it is mounted. */
export function createMenubarController(): Controller<PrimitiveMenubarApi> {
  return createController<PrimitiveMenubarApi>();
}
