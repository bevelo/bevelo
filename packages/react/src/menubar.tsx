/**
 * @stable
 */
import { Fragment, createElement } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type { MenubarItem } from "@bevelo/core";
import { menubarPrimitive } from "@bevelo/core/primitives/menubar";
import type {
  PrimitiveMenubarApi,
  PrimitiveMenubarOptions,
  PrimitiveMenubarState,
} from "@bevelo/core/primitives/menubar";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { MenubarProvider, useMenubarBar } from "./menubar-bar";
import type { MenubarOrientation } from "./menubar-bar";
import { renderElement } from "./primitive";
import type { PartElementProps, PartHostProps, PrimitiveState, RenderProp } from "./primitive";

// A menubar, in either of the two shapes a host writes it in.
//
// **Compound.** `<Menubar>` wraps one `<Menu>` per menu, and each menu's
// trigger is a row of the bar. The bar then owns what makes the row a menubar
// rather than a set of menu buttons: the single tab stop, the arrows between
// triggers, the typeahead, and the hand-off a pointer makes from one open menu
// to the next. `./menubar-bar` holds that behaviour; this file places the row
// and publishes the bar to the menus inside it.
//
// **Item model.** `items` describes the menus as data and the primitive owns
// the roving tab stop, the arrows, Home/End, Enter/Space reporting an open
// request, Escape reporting a close request, and every attribute. The bar
// reports intent and never renders a popup: `expanded` is read, never written,
// `onMenuOpen` is a request and the host renders the menu, and a disabled item
// is rendered, announced and skipped.
//
// Both shapes render `div[role=menubar][data-part=menubar]` around
// `button[role=menuitem]` per menu, and both hand `ref` the bar's root element.
// The imperative api (`focus`, `close`, `focusItem`) is reached through the
// `controller` prop; see `createMenubarController`.

export type MenubarProps = {
  /** Accessible name of the bar. */
  label?: string;
  /** Compound `<Menu>` items rendered inside the menubar. */
  children?: ReactNode;
  items?: readonly MenubarItem[];
  /** Which arrow pair moves between triggers. Defaults to horizontal. */
  orientation?: MenubarOrientation;
  /** Whether the arrows wrap at the ends. Defaults to true. */
  loop?: boolean;
  /** Turns every menu off: the triggers stay focusable and open nothing. */
  disabled?: boolean;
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
  /** Receives `focus()`, `close()`, `focusItem()` and the rest of the bar's api while mounted. */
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
}): ReactNode {
  return usePart<MenubarItemState>(
    props.handle as never,
    "menu-trigger",
    { children: props.item.label },
    undefined,
    { index: props.index },
  );
}

/** The bar's state, as a render function reads it. */
function barState(disabled: boolean): PrimitiveState {
  return {
    state: disabled ? "disabled" : "closed",
    disabled,
    pending: false,
    busy: false,
    open: false,
    pressed: false,
    checked: false,
    selected: false,
    expanded: false,
    value: undefined,
  };
}

/** A ref is either a callback or a mutable box. */
function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (ref === null || ref === undefined) {
    return;
  }
  if (typeof ref === "function") {
    ref(value);
    return;
  }
  (ref as { current: T | null }).current = value;
}

/** The compound bar: the row, and the menus inside it driven by `./menubar-bar`. */
function MenubarCompound(props: MenubarProps): ReactElement {
  const {
    label,
    children,
    items: _items,
    orientation = "horizontal",
    loop = true,
    disabled = false,
    expanded: _expanded,
    onMenuOpen: _onMenuOpen,
    onMenuClose: _onMenuClose,
    render,
    ref: hostRef,
    controller,
    className,
    style,
    ...element
  } = props;

  const { bar, api, ref: barRef, onKeyDown } = useMenubarBar({ orientation, loop, disabled });
  useControllerAttach(controller, api);

  const part: PartHostProps<PrimitiveState> = {
    role: "menubar",
    "data-slot": "menubar",
    "data-part": "menubar",
    "aria-orientation": orientation,
    "data-orientation": orientation,
    ...(disabled ? { "data-disabled": "" } : {}),
    ...(label === undefined ? {} : { "aria-label": label }),
    ...element,
    ...(className === undefined ? {} : { className }),
    ...(style === undefined ? {} : { style }),
    onKeyDown,
    ref: (node: HTMLElement | null) => {
      barRef(node);
      assignRef(hostRef, node);
    },
    children: createElement(MenubarProvider, { value: bar }, children),
  };

  return renderElement("div", part, render, barState(disabled)) as ReactElement;
}

/** The item-model bar: the primitive owns the row's state, React its elements. */
function MenubarItems(props: MenubarProps): ReactElement | null {
  const {
    label,
    children: _children,
    items,
    orientation: _orientation,
    loop: _loop,
    disabled: _disabled,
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

  const buttons: ReactNode[] = (items ?? []).map((item, index) =>
    createElement(MenubarItemNode, {
      key: item.value,
      handle: handle as never,
      index,
      item,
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

export function Menubar(props: MenubarProps): ReactElement | null {
  return props.items === undefined && props.children !== undefined
    ? createElement(MenubarCompound, props)
    : createElement(MenubarItems, props);
}

Menubar.displayName = "menubar";

/** A controller for a `Menubar`: its api (`focus`, `close`, `focusItem`, ...), once it is mounted. */
export function createMenubarController(): Controller<PrimitiveMenubarApi> {
  return createController<PrimitiveMenubarApi>();
}
