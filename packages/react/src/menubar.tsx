/**
 * @stable
 */
import { Fragment, createElement } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type { MenubarItem } from "@ui-kit/core";
import { menubarPrimitive } from "@ui-kit/core/primitives/menubar";
import type {
  PrimitiveMenubarApi,
  PrimitiveMenubarOptions,
  PrimitiveMenubarState,
} from "@ui-kit/core/primitives/menubar";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { useRovingFocus } from "./roving-focus";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

// The headless path for a menubar.
//
// The primitive owns the state that makes a menubar one: the roving tab stop, the
// arrows (wrapping), Home/End, Enter/Space reporting an open request, Escape
// reporting a close request, and every attribute. This wrapper places the row and
// one button per item; the only DOM work it adds is focusing the item the
// primitive's tab stop names after a keyboard move.
//
// What stayed the same: `expanded` is read, never written; `onMenuOpen` is a
// request and the host renders the popup; a disabled item is rendered, announced
// and skipped; the markup is `div[role=menubar][data-part=menubar]` around
// `button[role=menuitem][data-part=menu-trigger]` per item.
//
// What moved: the tab stop is written by the primitive (the engine used to write
// it after every patch), so the wrapper no longer needs a mounted element to
// start correct.
//
// `ref` receives the bar's root element. The imperative `api.focusItem` is reached
// through the `controller` prop (see `createMenubarController`), so a host shortcut
// can move focus without holding a handle.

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
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>;
  /** Receives the bar's root element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives `focusItem()` and the rest of the bar's api while mounted. */
  controller?: Controller<PrimitiveMenubarApi> | undefined;
  className?: string;
  style?: CSSProperties;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type MenubarPrimitiveHandle = HeadlessHandle<
  PrimitiveMenubarOptions,
  PrimitiveMenubarState,
  PrimitiveMenubarApi
>;

/** The item's part state, as a render function would see it. */
interface MenubarItemState {
  readonly value: string;
  readonly label: string;
  readonly disabled: boolean;
  readonly open: boolean;
  readonly state: "open" | "closed" | "disabled";
}

/**
 * One menu button. A component of its own because `usePart` is a hook and the
 * list length changes: a hook cannot live in the parent's map.
 */
function MenubarItemNode(props: {
  readonly handle: MenubarPrimitiveHandle;
  readonly index: number;
  readonly item: MenubarItem;
  readonly refFor: (value: string) => (node: HTMLElement | null) => void;
}): ReactNode {
  return usePart<MenubarItemState>(
    props.handle as never,
    "menu-trigger",
    { ref: props.refFor(props.item.value), children: props.item.label },
    undefined,
    { index: props.index },
  );
}

export function Menubar(props: MenubarProps): ReactElement | null {
  const {
    label,
    items,
    expanded,
    onMenuOpen,
    onMenuClose,
    render,
    ref: hostRef,
    controller,
    className,
    style,
    ...element
  } = props;

  // Only supplied names reach the primitive, so its defaults survive and an
  // absent `items` never turns into a fresh array the kernel would compare.
  const handle = usePrimitive(menubarPrimitive, {
    ...(label === undefined ? {} : { label }),
    ...(items === undefined ? {} : { items }),
    ...(expanded === undefined ? {} : { expanded }),
    ...(onMenuOpen === undefined ? {} : { onMenuOpen }),
    ...(onMenuClose === undefined ? {} : { onMenuClose }),
  });

  useControllerAttach(controller, handle.api);
  const state = handle.state as unknown as PrimitiveMenubarState;
  const roving = useRovingFocus(state.focusRequest, state.activeValue);

  const buttons: ReactNode[] = (items ?? []).map((item, index) =>
    createElement(MenubarItemNode, {
      key: item.value,
      handle: handle as never,
      index,
      item,
      refFor: roving.refFor,
    }),
  );

  return usePart(
    handle as never,
    "root",
    {
      ...element,
      ...(className === undefined ? {} : { className }),
      ...(style === undefined ? {} : { style }),
      ref: hostRef,
      children: createElement(Fragment, null, ...buttons),
    },
    render as never,
  ) as ReactElement | null;
}

Menubar.displayName = "menubar";

/** A controller for a `Menubar`: its api (`focusItem`, ...), once it is mounted. */
export function createMenubarController(): Controller<PrimitiveMenubarApi> {
  return createController<PrimitiveMenubarApi>();
}

export { MenubarRoot, MenubarMenuTrigger, MenubarSurface } from "./menubar-parts";
export type { MenubarRootProps } from "./menubar-parts";
