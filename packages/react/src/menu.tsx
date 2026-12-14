import type { ListDataItem } from "./compound-helpers";
import { ListItems, type ListParts } from "./list-items";
// A compound menu for React: JSX parts in, the kit's `menu` items out.
//
// This file is the compound surface and only that surface: the panel, its roving focus, submenu hovers, checkable
// items and dismissal all belong to @bevelo/core's `menu`, which the root
// mounts through the ordinary React adapter. What is new is the *shape* of the
// host's code, so the interesting decisions are all about the shape:
//
// 1. The parts are markers, not renderers. `MenuContent`, `MenuGroup`,
//    `MenuSeparator`, `MenuSub`, `MenuSubTrigger` and `MenuSubContent` render
//    nothing; `MenuTrigger` is the one part that produces DOM (the button the
//    host sees). The root walks its children once — recursively through
//    fragments and arrays — and builds the flat `items: MenuItem[]` list the
//    component takes. That matters because the core component owns and patches
//    its own DOM: React cannot mount part elements inside it, so the parts must
//    not be mounted at all. They are description, not DOM.
// 2. Only the named parts are read. A stray <div> among the children is
//    ignored silently, and that is documented here rather than warned about: a
//    host that puts a wrapper around items has made a mistake with no runtime
//    symptom, and a development warning in a render path is a cost every
//    production render pays for a case that never fires. The one exception is
//    `MenuContent`: it is walked through, because it is the panel's content
//    marker, not an item.
// 3. The model's `label` is text, read out of the item's children. What the
//    model cannot carry (a JSX label, `render`, `className`, attributes and
//    listeners) goes beside it, by item id, to the row the surface renders.
// 4. The trigger is a real button, and the root is the single source of the
//    open value. `MenuTrigger` is the anchor — it registers its element with
//    the root through context, and the root hands the menu `anchor: () => ref`.
//    The menu is always driven with `open` (never defaultOpen), because the
//    trigger's aria-expanded must not be able to disagree with what is on
//    screen: the same boolean renders the trigger and drives the panel.
//    `defaultOpen` is therefore the root's initial state, and `onOpenChange`
//    fires for both the trigger's request and the menu's own closes (select,
//    Escape, outside press, Tab).
// 5. The root renders nothing but its children and the hosted menu: a React
//    fragment wraps them, so the only DOM the compound parts contribute is the
//    trigger button. The panel itself is the core menu's portal, i.e. it lives
//    in the layer root, where the positioning engine expects it.
// 6. Keyboard and dismissal are the core menu's contract (roving focus,
//    Escape closes the topmost level, Tab leaves). The trigger handles only
//    ArrowDown and ArrowUp: a native button already turns Enter/Space into a
//    click, and a second path for those would toggle twice.
// 7. `render` on MenuTrigger replaces the button.
//    The render function receives the same bag every wrapper's render path
//    hands out - the kit's attributes translated through reactAttributes,
//    the ref that registers the anchor, the click that toggles, and the
//    trigger's children - and decides the tag. Removing the button does not
//    remove the contract: the props still carry the ARIA and the activation, but
//    the host owns the keyboard behaviour a native button supplies
//    (Enter/Space produce a click), which is why the prop's documentation says
//    so. The items and MenuSubTrigger take `render` as well, through their rows.
//
// @stable — follows semver.

import {
  Children,
  Fragment,
  cloneElement,
  createContext,
  createElement,
  isValidElement,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type {
  ComponentPropsWithoutRef,
  CSSProperties,
  ElementType,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactElement,
  ReactNode,
  Ref,
} from "react";
import { createDetails } from "@bevelo/core";
import type {
  AttrValue,
  ChangeDetails,
  MenuItem as MenuItemData,
  MenuItemKind,
  Placement,
  PositionAnchor,
  PositionAnchorInput,
  PopupPlacementProps,
  Schedule,
} from "@bevelo/core";
import { MENU_ITEM_SELECTOR } from "@bevelo/core/primitives/menu";
import type { PrimitiveMenuApi } from "@bevelo/core/primitives/menu";
import type { Controller } from "./controller";
import { Menu as MenuSurface } from "./menu-surface";
import { MenuHostsContext } from "./menu-rows";
import type { MenuItemState, MenuRowHost } from "./menu-rows";
import type { StateClassName } from "./state-class";
import { toChildren } from "./children";
import { reactAttributes } from "./describe";
import { useShortcut, useShortcutHint } from "./shortcuts";
import { renderElement, useIsClient, useIsomorphicLayoutEffect } from "./primitive";
import { createPortal } from "react-dom";
import type { PartElementProps, PartHostProps, PrimitiveState, RenderProp } from "./primitive";
import {
  asDecoration, asItemIcon,
  assignRef,
  createOverlayController,
  idlePartState,
  nodeText,
  pickDOMAttrs,
  pickPlacement,
  requireScope,
  type OverlayController,
  type OverlayOpenOptions,
} from "./compound-helpers";
import { useMenubar } from "./menubar-bar";
import type { MenubarBar, MenubarEntry } from "./menubar-bar";

export type { MenuItemState } from "./menu-rows";

export type MenuController<TPayload = unknown, TReturn = unknown> = OverlayController<
  TPayload,
  TReturn
> & {
  getPayload(): TPayload | undefined;
};

export function createMenuController<TPayload = unknown, TReturn = unknown>(): MenuController<
  TPayload,
  TReturn
> {
  const ctrl = createOverlayController<TPayload, TReturn>();
  return {
    ...ctrl,
    getPayload: () => ctrl._getState().payload,
  };
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** What identifies a part while children are being walked. */
type PartType =
  | typeof MenuItem
  | typeof MenuCheckboxItem
  | typeof MenuRadioItem
  | typeof MenuRadioGroup
  | typeof MenuItemGroup
  | typeof MenuSeparator
  | typeof MenuGroup
  | typeof MenuGroupLabel
  | typeof MenuContent
  | typeof MenuSub
  | typeof MenuSubTrigger
  | typeof MenuSubContent
  | typeof MenuItemIcon
  | typeof MenuItemIndicator
  | typeof MenuTrigger;

/** The root's props. */
export interface MenuProps extends PopupPlacementProps {
  /** The trigger and the panel's parts; only the parts are read. */
  readonly children?: ReactNode;
  /** Reports an activated command by its value. */
  readonly onAction?: ((value: string) => void) | undefined;
  /** The host's value. A present value makes the open state controlled. */
  readonly open?: boolean | undefined;
  /** What is open when the host does not control it. */
  readonly defaultOpen?: boolean | undefined;
  /**
   * Reported whenever the open value changes, whoever changed it.
   * `details.reason` names the cause, and `details.cancel()` keeps an
   * uncontrolled menu as it is.
   */
  readonly onOpenChange?: ((open: boolean, details: ChangeDetails<string>) => void) | undefined;
  /** Fires when any MenuCheckboxItem inside this menu toggles. */
  readonly onCheckedChange?:
    | ((checked: boolean, details: { readonly value: string }) => void)
    | undefined;
  /** Fires when a nested MenuRadioGroup selection changes. */
  readonly onChange?: ((value: string) => void) | undefined;
  /** Accessible name of the panel. */
  readonly label?: string | undefined;
  /** Preferred side for the panel; flips when there is no room. */
  readonly placement?: Placement | undefined;
  /** Whether activating a command closes the panel. Defaults to true. */
  readonly closeOnSelect?: boolean | undefined;
  /** Whether the arrows wrap at the ends of the menu. Defaults to true. */
  readonly loop?: boolean | undefined;
  /**
   * What the open menu keeps from the page. `"pointer"`: a press outside only
   * closes the menu. `true`: the page is also inert and does not scroll.
   * `false`: a press outside closes the menu and reaches what it hits.
   * Defaults to `"pointer"`, and to `false` in a Menubar.
   */
  readonly modal?: boolean | "pointer" | undefined;
  /**
   * `"popover"` places the menu at its trigger. `"sheet"` shows it across the
   * bottom of the screen and covers the page. `"auto"` is a sheet on small
   * touch screens. Defaults to `"popover"`.
   */
  readonly presentation?: "popover" | "sheet" | "auto" | undefined;
  /** How long a hover waits before a submenu opens, in milliseconds. */
  readonly hoverDelay?: number | undefined;
  /** The clock hover intent and typeahead run on. Defaults to setTimeout. */
  readonly schedule?: Schedule | undefined;
  /** Optional menu primitive or overlay controller. */
  readonly controller?:
    | MenuController<any, any>
    | Controller<PrimitiveMenuApi>
    | undefined;
}

/** Props of the trigger button. */
export interface MenuTriggerProps extends Omit<ComponentPropsWithoutRef<"button">, "type"> {
  readonly children?: ReactNode;
  readonly ref?: Ref<HTMLButtonElement> | undefined;
  readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  readonly controller?: MenuController<any, any> | Controller<PrimitiveMenuApi> | undefined;
  readonly payload?: unknown;
  /** A keyboard shortcut, like "mod+u", that opens the menu on its first item. */
  readonly shortcut?: string | undefined;
}

/** Props of a context-menu target area. */
export interface MenuContextTriggerProps extends ComponentPropsWithoutRef<"div"> {
  readonly children?: ReactNode;
  readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
}

/** Props of the panel content marker. */
export interface MenuContentProps<TPayload = unknown> extends PopupPlacementProps {
  readonly children?: ReactNode | ((state: { readonly payload: TPayload | undefined }) => ReactNode);
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly placement?: Placement | undefined;
  /** The element the menu and its submenus render into. Defaults to the kit's layer root. */
  readonly container?: HTMLElement | DocumentFragment | null | undefined;
  /** Renders the root panel where it is written, inside the host's own surface. */
  readonly inline?: boolean | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}

/** What a part passes on to the element rendered for it. */
type MenuElementProps = Omit<
  ComponentPropsWithoutRef<"div">,
  "children" | "className" | "defaultChecked" | "defaultValue" | "onChange" | "onSelect" | "role"
> & {
  readonly ref?: Ref<HTMLElement> | undefined;
  readonly className?: string | undefined;
};

/** What an item's row takes besides its data. */
type MenuRowProps = Omit<MenuElementProps, "className"> & {
  /** A class, or a function of the item's state that returns one. */
  readonly className?: StateClassName<MenuItemState>;
  /** Renders the item as another element, like a link, or through a function of its props and state. */
  readonly render?: RenderProp<PartElementProps<MenuItemState>, MenuItemState> | undefined;
};

/** Props of one command. */
export interface MenuItemProps extends MenuRowProps {
  /** What onAction reports; also the item's data model id. */
  readonly value?: string | undefined;
  readonly children?: ReactNode;
  /** The text typing finds the item by, when its content says more than its name. */
  readonly label?: string | undefined;
  /** Defaults to "item". Checkbox and radio items report their state. */
  readonly kind?: "item" | "checkbox" | "radio" | undefined;
  /** The checked state of a checkbox or radio item. */
  readonly checked?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  /** Marks a destructive command for styling. */
  readonly destructive?: boolean | undefined;
  /** Shortcut hint rendered after the label. */
  readonly shortcut?: string | undefined;
  /** Content rendered before the label, converted with toChildren. */
  readonly icon?: ReactNode;
  /** Runs when the item is chosen. `event.preventDefault()` cancels the choice:
   * the menu stays open, a checkable item keeps its state, and `onAction`
   * does not hear it. */
  readonly onSelect?: ((event: MenuSelectEvent) => void) | undefined;
  /** Whether choosing this item closes the menu. Defaults to the menu's
   * `closeOnSelect` for a command, and to false for a checkbox or radio item. */
  readonly closeOnSelect?: boolean | undefined;
}

/** What an item's `onSelect` receives. */
export interface MenuSelectEvent {
  /** Cancels the choice. */
  readonly preventDefault: () => void;
  readonly defaultPrevented: boolean;
}

/** Props of a checkbox item. */
export interface MenuCheckboxItemProps extends Omit<MenuItemProps, "kind"> {
  readonly defaultChecked?: boolean | undefined;
  readonly onCheckedChange?: ((checked: boolean) => void) | undefined;
}

/** Props of a radio group inside a menu. */
export interface MenuRadioGroupProps extends MenuElementProps {
  readonly label?: string | undefined;
  readonly name?: string | undefined;
  readonly value?: string | undefined;
  readonly defaultValue?: string | undefined;
  readonly onChange?: ((value: string) => void) | undefined;
  readonly children?: ReactNode;
}

/** Props of a radio item inside a MenuRadioGroup. */
export interface MenuRadioItemProps extends Omit<MenuItemProps, "kind" | "checked"> {
  readonly value: string;
}

/** Props of a group of related commands. */
export interface MenuGroupProps extends MenuElementProps {
  /** Visible and accessible name. A MenuGroupLabel child is read when absent. */
  readonly label?: string | undefined;
  readonly children?: ReactNode;
}

/** Props of the group's label marker, for a JSX label. */
export interface MenuGroupLabelProps {
  readonly children?: ReactNode;
}

export interface MenuItemSlotProps {
  readonly children?: ReactNode;
  readonly mirror?: boolean | undefined;
}

/** Props of a separator. */
export type MenuSeparatorProps = MenuElementProps;

/** Props of a submenu: a trigger and its content. */
export interface MenuSubProps {
  readonly children?: ReactNode;
  /** Whether the submenu's arrows wrap at the ends. Defaults to true. */
  readonly loop?: boolean | undefined;
}

export interface MenuSubTriggerProps extends MenuRowProps {
  readonly value?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly children?: ReactNode;
  readonly icon?: ReactNode;
}

export interface MenuSubContentProps extends MenuElementProps {
  readonly children?: ReactNode;
}

// ---------------------------------------------------------------------------
// The root's context: the one open value, the anchors and the panel's options.
// ---------------------------------------------------------------------------

interface MenuRoot {
  readonly open: boolean;
  readonly triggerId: string;
  /** The mounted trigger's id, which names the panel when no label does. */
  readonly triggerElementId: string | undefined;
  readonly toggle: (event?: Event) => void;
  /** Opens from the keyboard, focusing the first row or the last. */
  readonly openAt: (edge: "first" | "last") => void;
  readonly focusOnOpen: "first" | "last" | "panel";
  /** The menubar this menu is a row of, when it sits in one. */
  readonly bar: MenubarBar | null;
  /** This menu's registration in that menubar. */
  readonly barEntry: MenubarEntry | null;
  /** The placement the panel takes when neither the root nor the content names one. */
  readonly defaultPlacement: Placement;
  readonly registerTrigger: (element: HTMLButtonElement | null) => void;
  readonly registerContextTrigger: (element: HTMLElement | null) => void;
  readonly anchor: () => PositionAnchorInput | undefined;
  readonly contextTrigger: HTMLElement | null;
  readonly payload: unknown;
  readonly onOpenChange: (open: boolean, details: ChangeDetails<string>) => void;
  readonly onAction: ((value: string) => void) | undefined;
  readonly label: string;
  /** The root's placement props; the content's own win over these. */
  readonly placement: Record<string, unknown>;
  readonly closeOnSelect: boolean;
  readonly loop: boolean;
  readonly modal: boolean | "pointer";
  readonly presentation: "popover" | "sheet";
  readonly hoverDelay: number;
  readonly schedule: Schedule | undefined;
  readonly controller: Controller<PrimitiveMenuApi> | undefined;
  readonly checkboxState: Map<string, boolean>;
  readonly radioState: Map<string, string>;
  readonly onCheckedChange:
    | ((checked: boolean, details: { readonly value: string }) => void)
    | undefined;
  readonly onChange: ((value: string) => void) | undefined;
}

const MenuContext = createContext<MenuRoot | null>(null);

function useMenuRoot(part: string): MenuRoot {
  return requireScope(useContext(MenuContext), part, "Menu");
}

// ---------------------------------------------------------------------------
// Reading children
// ---------------------------------------------------------------------------

/** An item's host `onSelect`, asked before the choice lands, and the
 * uncontrolled state change that runs once it has. */
interface SelectHandlers {
  readonly before?: ((event: MenuSelectEvent) => void) | undefined;
  readonly after?: (() => void) | undefined;
}

/** One item read out of the tree, with the id counter for generated entries. */
interface Walk {
  readonly next: () => string;
  readonly selectMap: Map<string, SelectHandlers>;
  readonly rows: Map<string, MenuRowHost>;
  readonly panels: Map<string, MenuRowHost>;
  readonly checkboxState: Map<string, boolean>;
  readonly onMenuCheckedChange?:
    | ((checked: boolean, details: { readonly value: string }) => void)
    | undefined;
  readonly radioState: Map<string, string>;
  readonly onMenuRadioChange?: ((value: string) => void) | undefined;
}

const isMenuSlot = (el: ReactElement): boolean =>
  el.type === MenuItemIcon || el.type === MenuItemIndicator;

/** Flattens a ReactNode label to its text, ignoring icon/indicator slots. */
function textOf(node: ReactNode): string {
  return nodeText(node, isMenuSlot);
}

/** The props the model or the row's own contents take, which are no attributes. */
const MODEL_PROPS = new Set([
  "checked", "children", "className", "closeOnSelect", "defaultChecked", "defaultValue", "destructive",
  "disabled", "icon", "kind", "label", "loop", "name", "onChange", "onCheckedChange", "onSelect", "render",
  "shortcut", "style", "value",
]);

const isText = (node: ReactNode): boolean =>
  Children.toArray(node).every((child) => typeof child !== "object" || (isValidElement(child) && isMenuSlot(child)));

/** What a part gives its element, or undefined when it gives nothing. */
function hostOf(
  props: Record<string, unknown>,
  extra?: Partial<MenuRowHost>,
  named = false,
): MenuRowHost | undefined {
  const attrs: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (value !== undefined && !MODEL_PROPS.has(key)) attrs[key] = value;
  }
  if (typeof props["label"] === "string" && named) attrs["data-label"] = props["label"];
  if (props["destructive"] === true) attrs["data-destructive"] = "";
  const host: Record<string, unknown> = { ...extra };
  if (Object.keys(attrs).length > 0) host["attrs"] = attrs;
  for (const key of ["className", "style", "render"]) {
    if (props[key] !== undefined) host[key] = props[key];
  }
  return Object.keys(host).length === 0 ? undefined : (host as MenuRowHost);
}

function keepHost(hosts: Map<string, MenuRowHost>, id: string, host: MenuRowHost | undefined): void {
  if (host !== undefined) hosts.set(id, host);
}

/** A label that is more than text, for the row to render as it is. */
function contentOf(children: ReactNode): Partial<MenuRowHost> {
  return isText(children) ? {} : { content: children };
}

function itemKind(kind: MenuItemProps["kind"]): MenuItemKind {
  if (kind === "checkbox" || kind === "radio") {
    return kind;
  }
  return "item";
}

function iconChildren(icon: ReactNode): readonly import("@bevelo/core").Child[] | undefined {
  if (icon === null || icon === undefined || icon === false) {
    return undefined;
  }
  try {
    const converted = toChildren(icon);
    return converted.length === 0 ? undefined : converted;
  } catch {
    return undefined;
  }
}

function findPart<T extends PartType>(
  node: ReactNode,
  type: T,
): ReactElement<Record<string, unknown>> | undefined {
  if (node === null || node === undefined || typeof node === "boolean") {
    return undefined;
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findPart(child as ReactNode, type);
      if (hit) {
        return hit;
      }
    }
    return undefined;
  }
  if (!isValidElement(node)) {
    return undefined;
  }
  const element = node as ReactElement<Record<string, unknown>>;
  if (element.type === type) {
    return element;
  }
  if (element.type === Fragment) {
    return findPart(element.props["children"] as ReactNode, type);
  }
  return undefined;
}

function readItem(
  props: Record<string, unknown>,
  walk: Walk,
  forcedKind?: MenuItemKind,
  forcedChecked?: boolean,
  forcedSelect?: () => void,
): MenuItemData | undefined {
  const rawValue = props["value"];
  const label = textOf(props["children"] as ReactNode);
  const name = typeof props["aria-label"] === "string" ? props["aria-label"] : undefined;
  const content = contentOf(props["children"] as ReactNode);
  const value =
    typeof rawValue === "string" && rawValue !== ""
      ? rawValue
      : label || name || (content.content === undefined ? "" : walk.next());
  if (value === "") {
    return undefined;
  }
  const kind = forcedKind ?? itemKind(props["kind"] as MenuItemProps["kind"]);
  const iconSlot = findPart(props["children"] as ReactNode, MenuItemIcon);
  const rawIcon = (props["icon"] as ReactNode) ?? (iconSlot?.props["children"] as ReactNode);
  const mirror = iconSlot?.props["mirror"] === true;
  const icon = iconChildren(rawIcon);
  const custom = icon === undefined && rawIcon !== undefined && rawIcon !== null && rawIcon !== false;
  keepHost(walk.rows, value, hostOf(props, { ...content, ...(custom ? { icon: rawIcon } : {}) }, true));
  const checked = forcedChecked ?? props["checked"];
  const shortcut = props["shortcut"];
  const onSelect = props["onSelect"] as ((event: MenuSelectEvent) => void) | undefined;
  if (onSelect || forcedSelect) {
    walk.selectMap.set(value, { before: onSelect, after: forcedSelect });
  }
  const closeOnSelect = props["closeOnSelect"];
  return {
    id: value,
    label,
    kind,
    ...(name !== undefined && label === "" ? { name } : {}),
    ...(props["disabled"] === true ? { disabled: true } : {}),
    ...(typeof closeOnSelect === "boolean" ? { closeOnSelect } : {}),
    ...(typeof shortcut === "string" && shortcut !== "" ? { shortcut } : {}),
    ...(icon ? { icon } : custom ? { hasIcon: true } : {}),
    ...(mirror ? { mirror: true } : {}),
    ...(kind !== "item" && checked !== undefined ? { checked: checked === true } : {}),
  };
}

function readRadioGroup(props: Record<string, unknown>, walk: Walk, groupKey: string): MenuItemData {
  const label = groupLabel(props);
  const controlledValue = typeof props["value"] === "string" ? props["value"] : undefined;
  const defaultValue = typeof props["defaultValue"] === "string" ? props["defaultValue"] : undefined;
  const activeValue = controlledValue ?? walk.radioState.get(groupKey) ?? defaultValue;
  const onChange = props["onChange"] as ((val: string) => void) | undefined;
  const children: MenuItemData[] = [];
  const walkRadio = (node: ReactNode): void => {
    if (node === null || node === undefined || typeof node === "boolean") return;
    if (Array.isArray(node)) {
      for (const c of node) walkRadio(c as ReactNode);
      return;
    }
    if (!isValidElement(node)) return;
    const el = node as ReactElement<Record<string, unknown>>;
    if (el.type === Fragment) {
      walkRadio(el.props["children"] as ReactNode);
      return;
    }
    if (el.type === MenuRadioItem || el.type === MenuItem) {
      const val = el.props["value"];
      const checked = typeof val === "string" && val === activeValue;
      const item = readItem(
        el.props,
        walk,
        "radio",
        checked,
        typeof val === "string"
          ? () => {
              walk.radioState.set(groupKey, val);
              onChange?.(val);
              walk.onMenuRadioChange?.(val);
            }
          : undefined,
      );
      if (item) children.push(item);
    }
  };
  walkRadio(props["children"] as ReactNode);
  const id = walk.next();
  keepHost(walk.rows, id, hostOf(props));
  return { id, label, kind: "group", children };
}

/** A group's label: its `label` prop, else the text of its MenuGroupLabel. */
function groupLabel(props: Record<string, unknown>): string {
  const labelProp = props["label"];
  if (typeof labelProp === "string" && labelProp !== "") {
    return labelProp;
  }
  const labelPart = findPart(props["children"] as ReactNode, MenuGroupLabel);
  return labelPart ? textOf(labelPart.props["children"] as ReactNode) : "";
}

/** Appends one group's model entry. */
function readGroup(
  props: Record<string, unknown>,
  walk: Walk,
): MenuItemData {
  const content = props["children"] as ReactNode;
  const label = groupLabel(props);
  const children: MenuItemData[] = [];
  appendParts(content, children, walk);
  const id = walk.next();
  keepHost(walk.rows, id, hostOf(props));
  return {
    id,
    label,
    kind: "group",
    children,
  };
}

/** Appends one submenu's model entry, reading its trigger and content parts. */
function readSubmenu(
  props: Record<string, unknown>,
  walk: Walk,
): MenuItemData | undefined {
  const content = props["children"] as ReactNode;
  const trigger = findPart(content, MenuSubTrigger);
  if (!trigger) {
    return undefined;
  }
  const rawValue = trigger.props["value"];
  const subLabel = textOf(trigger.props["children"] as ReactNode);
  const value =
    typeof rawValue === "string" && rawValue !== ""
      ? rawValue
      : subLabel || walk.next();
  const panel = findPart(content, MenuSubContent);
  const children: MenuItemData[] = [];
  if (panel) {
    appendParts(panel.props["children"] as ReactNode, children, walk);
    keepHost(walk.panels, value, hostOf(panel.props));
  }
  keepHost(walk.rows, value, hostOf(trigger.props, contentOf(trigger.props["children"] as ReactNode)));
  const icon = iconChildren(trigger.props["icon"] as ReactNode);
  const labelText = subLabel;
  return {
    id: value,
    label: labelText,
    kind: "submenu",
    ...(icon ? { icon } : {}),
    ...(trigger.props["disabled"] === true ? { disabled: true } : {}),
    ...(props["loop"] === false ? { loop: false } : {}),
    children,
  };
}

/**
 * Walks a part tree once, in document order, appending model entries.
 *
 * Fragments and arrays are flattened, and any other element is ignored: the
 * parts are the whole language, and a wrapper the host invented cannot be
 * represented in the model. Nothing is mounted from this walk; it is pure
 * description. It stays a walk because the core menu renders the items itself
 * and needs the whole model on its first render, a server render included.
 */
function appendParts(node: ReactNode, into: MenuItemData[], walk: Walk): void {
  if (node === null || node === undefined || typeof node === "boolean") {
    return;
  }
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") {
    return;
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      appendParts(child as ReactNode, into, walk);
    }
    return;
  }
  if (!isValidElement(node)) {
    return;
  }
  const element = node as ReactElement<Record<string, unknown>>;
  const type = element.type;
  if (type === Fragment) {
    appendParts(element.props["children"] as ReactNode, into, walk);
    return;
  }
  if (type === MenuItem) {
    const item = readItem(element.props, walk);
    if (item) {
      into.push(item);
    }
    return;
  }
  if (type === MenuCheckboxItem) {
    const controlled = element.props["checked"];
    const rawVal = element.props["value"];
    const fallbackLabel = textOf(element.props["children"] as ReactNode);
    const valKey =
      typeof rawVal === "string" && rawVal !== "" ? rawVal : fallbackLabel || walk.next();
    const checked =
      controlled !== undefined
        ? controlled === true
        : walk.checkboxState.has(valKey)
          ? walk.checkboxState.get(valKey) === true
          : element.props["defaultChecked"] === true;
    const onCheckedChange = element.props["onCheckedChange"] as ((next: boolean) => void) | undefined;
    const item = readItem(
      { ...element.props, value: valKey },
      walk,
      "checkbox",
      checked,
      () => {
        const nextChecked = !checked;
        if (controlled === undefined) {
          walk.checkboxState.set(valKey, nextChecked);
        }
        onCheckedChange?.(nextChecked);
        walk.onMenuCheckedChange?.(nextChecked, { value: valKey });
      },
    );
    if (item) {
      into.push(item);
    }
    return;
  }
  if (type === MenuRadioGroup) {
    const groupKey =
      (typeof element.props["name"] === "string" && element.props["name"]) || walk.next();
    into.push(readRadioGroup(element.props, walk, groupKey));
    return;
  }
  if (type === MenuRadioItem) {
    const item = readItem(element.props, walk, "radio", element.props["checked"] === true);
    if (item) {
      into.push(item);
    }
    return;
  }
  if (type === MenuSeparator) {
    const id = walk.next();
    keepHost(walk.rows, id, hostOf(element.props));
    into.push({ id, label: "", kind: "separator" });
    return;
  }
  if (type === MenuGroup || type === MenuItemGroup) {
    into.push(readGroup(element.props, walk));
    return;
  }
  if (type === MenuSub) {
    const submenu = readSubmenu(element.props, walk);
    if (submenu) {
      into.push(submenu);
    }
  }
  // Everything else — a stray wrapper, MenuGroupLabel out of place,
  // MenuSubTrigger outside a MenuSub, MenuTrigger inside the content — is not
  // an entry. Ignoring is the documented behaviour.
}

/** The model items for a Menu's children, built once per render. */
function readItems(
  children: ReactNode,
  opts: {
    readonly checkboxState: Map<string, boolean>;
    readonly radioState: Map<string, string>;
    readonly onMenuCheckedChange?:
      | ((checked: boolean, details: { readonly value: string }) => void)
      | undefined;
    readonly onMenuRadioChange?: ((value: string) => void) | undefined;
  },
): {
  items: MenuItemData[];
  selectMap: Map<string, SelectHandlers>;
  hosts: { rows: Map<string, MenuRowHost>; panels: Map<string, MenuRowHost> };
} {
  let generated = 0;
  const selectMap = new Map<string, SelectHandlers>();
  const hosts = { rows: new Map<string, MenuRowHost>(), panels: new Map<string, MenuRowHost>() };
  const walk: Walk = {
    next: () => {
      generated += 1;
      return "menu-part-" + String(generated);
    },
    selectMap,
    ...hosts,
    checkboxState: opts.checkboxState,
    radioState: opts.radioState,
    onMenuCheckedChange: opts.onMenuCheckedChange,
    onMenuRadioChange: opts.onMenuRadioChange,
  };
  const items: MenuItemData[] = [];
  appendParts(children, items, walk);
  return { items, selectMap, hosts };
}

// ---------------------------------------------------------------------------
// Parts inside host components
// ---------------------------------------------------------------------------
//
// The walk above reads the parts MenuContent can see in its own children. A
// part a host component renders is out of its sight, so MenuContent also
// renders its children (the parts render nothing) and each part registers its
// type and props, under the group or submenu it sits in. They render on the
// client only, into a detached element, so a wrapper's own markup stays out of
// the page and the server markup is the walk's. When the registered
// parts describe a different model than the walk, MenuContent reads its model
// from an element tree rebuilt out of the registrations, in mount order.

interface MenuPartRegistration {
  readonly type: ElementType;
  props: Record<string, unknown>;
  readonly parent: object | null;
}

interface MenuPartRegistry {
  readonly register: (token: object, registration: MenuPartRegistration) => () => void;
  readonly changed: () => void;
}

const MenuPartRegistryContext = createContext<MenuPartRegistry | null>(null);
const MenuPartParentContext = createContext<object | null>(null);

/** The types whose children are parts, rebuilt from their registered descendants. */
function isContainerPart(type: ElementType): boolean {
  return type === MenuGroup || type === MenuRadioGroup || type === MenuSub || type === MenuSubContent;
}

function useMenuPart(type: ElementType, props: Record<string, unknown>): object {
  const registry = useContext(MenuPartRegistryContext);
  const parent = useContext(MenuPartParentContext);
  const [token] = useState(() => ({}));
  const registration = useRef<MenuPartRegistration | null>(null);
  useIsomorphicLayoutEffect(() => {
    if (registry === null) return;
    const entry: MenuPartRegistration = { type, props, parent };
    registration.current = entry;
    return registry.register(token, entry);
  }, [registry, parent, type, token]);
  // A host component re-rendering a part changes its props without MenuContent
  // rendering; the registry is told so it can read them again.
  useIsomorphicLayoutEffect(() => {
    const entry = registration.current;
    if (entry === null || entry.props === props) return;
    const before = entry.props;
    entry.props = props;
    for (const key in before) {
      if (!Object.hasOwn(before, key) || key === "children") continue;
      if (!Object.hasOwn(props, key) || !Object.is(before[key], props[key])) {
        registry?.changed();
        return;
      }
    }
    for (const key in props) {
      if (!Object.hasOwn(props, key) || key === "children") continue;
      if (!Object.hasOwn(before, key) && props[key] !== undefined) {
        registry?.changed();
        return;
      }
    }
    if (isContainerPart(type) || Object.is(before["children"], props["children"])) return;
    const children = props["children"] as ReactNode;
    if (!isText(children) || textOf(before["children"] as ReactNode) !== textOf(children)) {
      registry?.changed();
    }
  });
  return token;
}

function useMenuContainer(type: ElementType, props: Record<string, unknown>): ReactNode {
  const token = useMenuPart(type, props);
  const registry = useContext(MenuPartRegistryContext);
  if (registry === null) return null;
  return createElement(MenuPartParentContext.Provider, { value: token }, props["children"] as ReactNode);
}

/** The element tree the registered parts describe. */
function rebuildParts(registrations: ReadonlyMap<object, MenuPartRegistration>): ReactNode {
  const byParent = new Map<object | null, Array<[object, MenuPartRegistration]>>();
  for (const [token, registration] of registrations) {
    const siblings = byParent.get(registration.parent) ?? [];
    siblings.push([token, registration]);
    byParent.set(registration.parent, siblings);
  }
  let key = 0;
  const build = (parent: object | null): ReactNode[] =>
    (byParent.get(parent) ?? []).map(([token, registration]) =>
      createElement(registration.type, {
        ...registration.props,
        key: (key += 1),
        ...(isContainerPart(registration.type) ? { children: build(token) } : {}),
      }),
    );
  return build(null);
}

function sameModel(a: readonly MenuItemData[], b: readonly MenuItemData[]): boolean {
  return (
    a.length === b.length &&
    a.every((item, index) => {
      const other = b[index];
      return (
        other !== undefined &&
        item.id === other.id &&
        item.label === other.label &&
        item.kind === other.kind &&
        item.disabled === other.disabled &&
        item.checked === other.checked &&
        item.closeOnSelect === other.closeOnSelect &&
        item.loop === other.loop &&
        item.shortcut === other.shortcut &&
        JSON.stringify(item.icon) === JSON.stringify(other.icon) &&
        sameModel(item.children ?? [], other.children ?? [])
      );
    })
  );
}

/**
 * The parts MenuContent reads its model from: its own children, or, once the
 * registered parts describe a different model, the tree rebuilt from them.
 */
function useMenuParts(
  parts: ReactNode,
  read: (node: ReactNode) => readonly MenuItemData[],
): { readonly source: ReactNode; readonly registry: MenuPartRegistry } {
  const registrations = useRef(new Map<object, MenuPartRegistration>());
  const sync = useRef({ mounted: false, dirty: false });
  const [useRegistered, setUseRegistered] = useState(false);
  const [, bump] = useState(0);
  const registry = useMemo<MenuPartRegistry>(() => {
    const changed = (): void => {
      sync.current.dirty = true;
      if (sync.current.mounted) bump((count) => count + 1);
    };
    return {
      register: (token, registration) => {
        registrations.current.set(token, registration);
        changed();
        return () => {
          registrations.current.delete(token);
          changed();
        };
      },
      changed,
    };
  }, []);
  const readRef = useRef(read);
  readRef.current = read;
  useIsomorphicLayoutEffect(() => {
    sync.current.mounted = true;
    if (!sync.current.dirty) return;
    sync.current.dirty = false;
    const rebuilt = registrations.current.size === 0 ? undefined : rebuildParts(registrations.current);
    setUseRegistered(rebuilt !== undefined && !sameModel(readRef.current(parts), readRef.current(rebuilt)));
  });
  useIsomorphicLayoutEffect(
    () => () => {
      sync.current.mounted = false;
    },
    [],
  );
  const source = useRegistered && registrations.current.size > 0 ? rebuildParts(registrations.current) : parts;
  return { source, registry };
}

// ---------------------------------------------------------------------------
// The parts
// ---------------------------------------------------------------------------

/** A command. The root reads it into the model, and its row renders it. */
export function MenuItem(props: MenuItemProps): ReactNode {
  useMenuPart(MenuItem, props as unknown as Record<string, unknown>);
  const root = useContext(MenuContext);
  const iconOnly = onlyIcons(props.children) && !hasAriaLabel(props);
  const rootId = root?.triggerId;
  useIsomorphicLayoutEffect(() => {
    if (iconOnly && rootId !== undefined && isDevelopmentBuild()) {
      console.warn(
        `Menu #${rootId}: an item with only an icon has no accessible name. Give it an aria-label.`,
      );
    }
  }, [iconOnly, rootId]);
  return null;
}
MenuItem.displayName = "MenuItem";

/** Whether an item's content is icons alone, with no text a screen reader could read. */
function onlyIcons(children: ReactNode): boolean {
  const nodes = Children.toArray(children);
  return nodes.length > 0 && nodes.every((node) => isValidElement(node) && node.type === MenuItemIcon);
}

function hasAriaLabel(props: object): boolean {
  return (props as Record<string, unknown>)["aria-label"] !== undefined;
}

declare const process: { readonly env: { readonly NODE_ENV?: string } };

function isDevelopmentBuild(): boolean {
  try {
    return process.env.NODE_ENV !== "production";
  } catch {
    return false;
  }
}

export function MenuCheckboxItem(props: MenuCheckboxItemProps): ReactNode {
  useMenuPart(MenuCheckboxItem, props as unknown as Record<string, unknown>);
  return null;
}
MenuCheckboxItem.displayName = "MenuCheckboxItem";

export function MenuRadioGroup(props: MenuRadioGroupProps): ReactNode {
  return useMenuContainer(MenuRadioGroup, props as unknown as Record<string, unknown>);
}
MenuRadioGroup.displayName = "MenuRadioGroup";

export function MenuRadioItem(props: MenuRadioItemProps): ReactNode {
  useMenuPart(MenuRadioItem, props as unknown as Record<string, unknown>);
  return null;
}
MenuRadioItem.displayName = "MenuRadioItem";

export function MenuItemIcon(_props: MenuItemSlotProps): ReactNode {
  return null;
}
MenuItemIcon.displayName = "MenuItemIcon";

export function MenuItemIndicator(_props: MenuItemSlotProps): ReactNode {
  return null;
}
MenuItemIndicator.displayName = "MenuItemIndicator";

/** A separator. Renders nothing; the root reads it into the model. */
export function MenuSeparator(props: MenuSeparatorProps): ReactNode {
  useMenuPart(MenuSeparator, props as unknown as Record<string, unknown>);
  return null;
}
MenuSeparator.displayName = "MenuSeparator";

/** A group of commands. Renders nothing; the root reads it into the model. */
export function MenuGroup(props: MenuGroupProps): ReactNode {
  return useMenuContainer(MenuGroup, props as unknown as Record<string, unknown>);
}
MenuGroup.displayName = "MenuGroup";

/** A group's JSX label. Renders nothing; MenuGroup reads its text. */
export function MenuGroupLabel(props: MenuGroupLabelProps): ReactNode {
  useMenuPart(MenuGroupLabel, props as unknown as Record<string, unknown>);
  return null;
}
MenuGroupLabel.displayName = "MenuGroupLabel";

/** Another name for `MenuGroup`. */
export const MenuItemGroup = MenuGroup;

/**
 * The panel: reads its item parts into the core model and mounts the core menu
 * against the root's trigger. Placement props set here win over the root's.
 */
export function MenuContent<TPayload = unknown>(props: MenuContentProps<TPayload>): ReactNode {
  const root = useMenuRoot("MenuContent");
  const { children, className, style, container, inline, ...rest } = props;
  const payload = root.payload as TPayload | undefined;
  // Kept while its inputs are the same, so a render the parts caused does not
  // hand them new props that cause another.
  const parts = useMemo(
    () => (typeof children === "function" ? children({ payload }) : children),
    [children, payload],
  );
  const readOptions = {
    checkboxState: root.checkboxState,
    radioState: root.radioState,
    onMenuCheckedChange: root.onCheckedChange,
    onMenuRadioChange: root.onChange,
  };
  const { source, registry } = useMenuParts(parts, (node) => readItems(node, readOptions).items);
  const isClient = useIsClient();
  const [, rerender] = useState(0);
  const [detached] = useState(() => (typeof document === "undefined" ? null : document.createElement("div")));
  const partsHost = isClient ? detached : null;
  const { items, selectMap, hosts } = readItems(source, readOptions);
  const contextTrigger = root.contextTrigger;
  return (
    <MenuHostsContext.Provider value={hosts}>
      {partsHost === null
        ? null
        : createPortal(
            <MenuPartRegistryContext.Provider value={registry}>{parts}</MenuPartRegistryContext.Provider>,
            partsHost,
          )}
      <MenuSurface
        anchor={root.anchor}
        {...(contextTrigger ? { contextTrigger: () => contextTrigger } : {})}
        items={items}
        open={root.open}
        onOpenChange={root.onOpenChange}
        onBeforeSelect={(value, details) => {
          selectMap.get(value)?.before?.({
            preventDefault: details.cancel,
            get defaultPrevented() {
              return details.canceled;
            },
          });
        }}
        onSelect={(value) => {
          selectMap.get(value)?.after?.();
          // An uncontrolled checkbox or radio item keeps its state in the
          // root's maps, which React does not watch: read them again.
          rerender((count) => count + 1);
          root.onAction?.(value);
        }}
        label={root.label}
        {...(root.label === "" && root.triggerElementId !== undefined
          ? { "aria-labelledby": root.triggerElementId }
          : {})}
        {...(root.bar === null
          ? {}
          : {
              // Every panel of every menu in a bar lives in the one element the
              // bar owns, so the bar can hear the keys that cross between them.
              ...(root.bar.container === undefined ? {} : { container: root.bar.container }),
              ref: (element: HTMLElement | null) => {
                if (root.barEntry !== null) {
                  root.barEntry.panel = element;
                }
              },
            })}
        {...pickPlacement({ placement: root.defaultPlacement }, root.placement, rest)}
        className={className}
        style={style}
        {...pickDOMAttrs(rest)}
        closeOnSelect={root.closeOnSelect}
        focusOnOpen={root.focusOnOpen}
        loop={root.loop}
        modal={root.modal}
        {...(container ? { container } : {})}
        presentation={root.presentation}
        {...(inline === undefined ? {} : { inline })}
        hoverDelay={root.hoverDelay}
        {...(root.controller ? { controller: root.controller } : {})}
        {...(root.schedule ? { schedule: root.schedule } : {})}
      />
    </MenuHostsContext.Provider>
  );
}
MenuContent.displayName = "MenuContent";

/** A submenu. Renders nothing; the root reads its trigger and content. */
export function MenuSub(props: MenuSubProps): ReactNode {
  return useMenuContainer(MenuSub, props as unknown as Record<string, unknown>);
}
MenuSub.displayName = "MenuSub";

/** The command that opens a submenu. Renders nothing; MenuSub reads it. */
export function MenuSubTrigger(props: MenuSubTriggerProps): ReactNode {
  useMenuPart(MenuSubTrigger, props as unknown as Record<string, unknown>);
  return null;
}
MenuSubTrigger.displayName = "MenuSubTrigger";

/** A submenu's content marker. Renders nothing; MenuSub reads through it. */
export function MenuSubContent(props: MenuSubContentProps): ReactNode {
  return useMenuContainer(MenuSubContent, props as unknown as Record<string, unknown>);
}
MenuSubContent.displayName = "MenuSubContent";

/** The trigger's click handler, as React types it for a button. */
type TriggerClick = NonNullable<ComponentPropsWithoutRef<"button">["onClick"]>;
type TriggerKeyDown = NonNullable<ComponentPropsWithoutRef<"button">["onKeyDown"]>;

function triggerState(open: boolean, disabled: boolean): PrimitiveState {
  return idlePartState({
    state: open ? "open" : "closed",
    disabled,
    open,
    expanded: open,
  });
}

/** How long a press must last for its release on an item to choose the item. */
const DRAG_SELECT_MS = 200;

/**
 * Chooses the item a press that opened the menu is released on. A quick click
 * chooses nothing, even when the menu opened under the pointer. A submenu's row
 * is left as hovering made it.
 */
function selectOnRelease(press: PointerEvent): () => void {
  const doc = (press.target as Node).ownerDocument ?? document;
  const stop = (): void => {
    doc.removeEventListener("pointerup", onUp, true);
    doc.removeEventListener("pointercancel", stop, true);
  };
  const onUp = (event: PointerEvent): void => {
    if (event.pointerId !== press.pointerId) return;
    stop();
    const target = event.target;
    const row = target instanceof Element ? target.closest<HTMLElement>(MENU_ITEM_SELECTOR) : null;
    if (
      row !== null && row.closest('[data-slot="menu-content"]') !== null &&
      !row.hasAttribute("aria-haspopup") && event.timeStamp - press.timeStamp >= DRAG_SELECT_MS
    ) {
      row.click();
    }
  };
  doc.addEventListener("pointerup", onUp, true);
  doc.addEventListener("pointercancel", stop, true);
  return stop;
}

const SHEET_QUERY = "(pointer: coarse) and (max-width: 640px)";

function subscribeSheet(listener: () => void): () => void {
  const query = window.matchMedia?.(SHEET_QUERY);
  query?.addEventListener("change", listener);
  return () => query?.removeEventListener("change", listener);
}

/** Whether `"auto"` presents a sheet: a small screen used by touch. */
function useSheetScreen(): boolean {
  return useSyncExternalStore(
    subscribeSheet,
    () => window.matchMedia?.(SHEET_QUERY).matches === true,
    () => false,
  );
}

/**
 * The trigger: a real `button[aria-haspopup="menu"][aria-expanded]`.
 *
 * It is the menu's anchor, so the element itself is handed to the root through
 * context (the root's `anchor` callback reads that ref on every reposition,
 * which is why a moving trigger stays correct). Its own onClick runs after the
 * toggle, so a host that logs a press does not have to re-implement the toggle
 * and cannot accidentally suppress it by calling preventDefault.
 *
 * `disabled` is announced, not native: the kit's convention (trigger-menu does
 * the same) is that a disabled control stays focusable and announced, and the
 * parts' button blocks opening rather than going unfocusable. A trigger that is
 * disabled still forwards every other button prop.
 *
 * The default path and the render path are built from one bag of props so the
 * two cannot drift: `render` receives exactly what the button would have
 * received, and `renderElement` decides which of the two runs (the same helper
 * every wrapper's render path uses).
 */
export function MenuTrigger(props: MenuTriggerProps): ReactElement {
  const root = useContext(MenuContext);
  const {
    ref: forwardedRef,
    id,
    disabled,
    children,
    onClick,
    onKeyDown,
    onMouseDown,
    onPointerDown,
    render,
    controller,
    payload,
    shortcut,
    ...rest
  } = props;
  if (root === null && controller === undefined) {
    throw new Error("<MenuTrigger> must be rendered inside <Menu>.");
  }
  const triggerElement = useRef<HTMLButtonElement | null>(null);
  const bar = root?.bar ?? null;
  const barEntry = root?.barEntry ?? null;
  const setRef = (element: HTMLButtonElement | null): void => {
    triggerElement.current = element;
    root?.registerTrigger(element);
    if (barEntry !== null) {
      barEntry.trigger = element;
    }
    assignRef(forwardedRef, element);
  };
  const open = root?.open ?? false;
  // The bar searches its triggers by text and refuses to open a disabled one,
  // so the registration carries both.
  const barDisabled = disabled === true || bar?.disabled === true;
  useIsomorphicLayoutEffect(() => {
    if (barEntry === null) {
      return;
    }
    barEntry.disabled = barDisabled;
    barEntry.label = textOf(children);
  });
  useShortcut(
    shortcut,
    () => {
      if (barDisabled || root === null) return false;
      if (root.open) root.toggle();
      else root.openAt("first");
      return undefined;
    },
    { layer: triggerElement },
  );
  const keyshortcuts = useShortcutHint(shortcut).ariaKeyshortcuts;
  // The kit's own attributes, spelled the way the description channel spells
  // them: reactAttributes turns them into React props, so a render function
  // receives the names React writes (and the server path spells them the same
  // way) rather than a second, hand-maintained list.
  const attrs: Record<string, AttrValue> = {
    type: "button",
    "data-slot": "menu-trigger",
    ...(id ?? root?.triggerId ? { id: id ?? root?.triggerId } : {}),
    // A trigger inside a menubar is one of its rows, so it carries the row's
    // role; on its own it is a plain menu button.
    ...(bar === null ? {} : { role: "menuitem" }),
    "aria-haspopup": "menu",
    "aria-expanded": open ? "true" : "false",
    ...(barDisabled ? { "aria-disabled": "true", "data-disabled": "" } : {}),
    ...(keyshortcuts === "" ? {} : { "aria-keyshortcuts": keyshortcuts }),
    "data-state": barDisabled && bar !== null ? "disabled" : open ? "open" : "closed",
  };
  // A mouse press opens the menu at once, so it can drag to an item and let go
  // there. The click that ends the same press is not a second one.
  const pressOpened = useRef(false);
  const releasePress = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => releasePress.current?.(), []);
  const pressable = root !== null && bar === null;
  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    onPointerDown?.(event);
    pressOpened.current = false;
    if (
      event.defaultPrevented || !pressable || disabled === true || root.open ||
      event.pointerType !== "mouse" || event.button !== 0 || event.ctrlKey
    ) {
      return;
    }
    pressOpened.current = true;
    // The press's own focus is canceled below, since it would land after the
    // menu took focus; the trigger is still where focus returns to.
    event.currentTarget.focus({ preventScroll: true });
    releasePress.current?.();
    releasePress.current = selectOnRelease(event.nativeEvent);
    root.toggle(event.nativeEvent);
  };
  const handleMouseDown = (event: ReactMouseEvent<HTMLButtonElement>): void => {
    onMouseDown?.(event);
    if (pressOpened.current) event.preventDefault();
  };
  const handleClick: TriggerClick = (event) => {
    // A keyboard or scripted click has no press behind it, and its detail is 0.
    const ownPress = pressOpened.current && event.detail !== 0;
    pressOpened.current = false;
    if (!barDisabled && !ownPress) {
      if (root !== null) {
        root.toggle(event.nativeEvent);
      } else if (controller !== undefined) {
        (controller as unknown as { open?: (opts?: unknown) => unknown }).open?.({
          payload,
          anchor: event.currentTarget,
        });
      }
    }
    onClick?.(event);
  };
  // The menu button pattern's arrows: ArrowDown opens on the first row and
  // ArrowUp on the last. Enter and Space reach the click above.
  const handleKeyDown: TriggerKeyDown = (event) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || barDisabled || root === null) {
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      root.openAt(event.key === "ArrowDown" ? "first" : "last");
    }
  };
  // Inside a bar the pointer is one of the ways a menu opens: crossing a
  // trigger while another menu is open hands over to this one. The press keeps
  // its own focus out of it, so a menu the pointer opened keeps focus where the
  // menu put it.
  const barPointer =
    bar === null || barEntry === null
      ? {}
      : {
          onPointerMove: (event: ReactPointerEvent<HTMLButtonElement>) => {
            if (event.pointerType === "touch") {
              return;
            }
            bar.pointerOn(barEntry.token, { x: event.clientX, y: event.clientY });
          },
          onPointerLeave: () => bar.pointerOff(barEntry.token),
          onMouseDown: (event: ReactMouseEvent<HTMLButtonElement>) => {
            onMouseDown?.(event);
            event.preventDefault();
          },
        };
  // The host's own props go under the kit's, exactly as the JSX spread did
  // (kit attributes were written after the spread): a host can restyle the
  // trigger, not redefine what it announces.
  const part: PartHostProps<PrimitiveState> = {
    ...rest,
    ...reactAttributes("button", attrs),
    ...barPointer,
    ref: setRef,
    ...(bar === null ? { onPointerDown: handlePointerDown, onMouseDown: handleMouseDown } : { onPointerDown }),
    onClick: handleClick,
    onKeyDown: handleKeyDown,
    children,
  };
  return renderElement(
    "button",
    part,
    render,
    triggerState(open, disabled === true),
  ) as ReactElement;
}
MenuTrigger.displayName = "MenuTrigger";

// ---------------------------------------------------------------------------
// The root
// ---------------------------------------------------------------------------

/** The area whose context-menu gesture opens the menu at the pointer. */
export function MenuContextTrigger(props: MenuContextTriggerProps): ReactElement {
  const root = useMenuRoot("MenuContextTrigger");
  const { children, render, ...rest } = props;
  if (render !== undefined) {
    return renderElement(
      "div",
      {
        ...reactAttributes("div", { "data-slot": "menu-context-trigger" }),
        ref: (el: unknown) => root.registerContextTrigger(el instanceof HTMLElement ? el : null),
      },
      render,
      triggerState(root.open, false),
    ) as ReactElement;
  }
  if (isValidElement(children) && children.type !== Fragment) {
    return cloneElement(children as ReactElement<Record<string, unknown>>, {
      ref: (el: unknown) => root.registerContextTrigger(el instanceof HTMLElement ? el : null),
    });
  }
  return (
    <div
      data-slot="menu-context-trigger"
      {...rest}
      ref={(el) => root.registerContextTrigger(el)}
    >
      {children}
    </div>
  );
}
MenuContextTrigger.displayName = "MenuContextTrigger";

/**
 * The compound menu.
 *
 * It owns the one open boolean (the host's when `open` is present, its own
 * otherwise) and publishes it, with the trigger as the anchor, to the parts.
 * It renders its children only: MenuContent mounts the panel.
 */
export function Menu(props: MenuProps): ReactElement {
  const {
    children,
    onAction,
    open: controlledOpen,
    defaultOpen = false,
    onOpenChange,
    onCheckedChange,
    onChange,
    label,
    closeOnSelect,
    loop = true,
    modal,
    presentation = "popover",
    hoverDelay,
    schedule,
    controller,
  } = props;
  const sheetScreen = useSheetScreen();
  const isOverlayController =
    controller !== undefined && typeof (controller as MenuController)._attach === "function";
  const overlayCtrl = isOverlayController ? (controller as MenuController) : undefined;
  const primitiveCtrl = !isOverlayController
    ? (controller as Controller<PrimitiveMenuApi> | undefined)
    : undefined;
  const bar = useMenubar();
  const [barEntry] = useState<MenubarEntry>(() => ({
    token: {},
    trigger: null,
    panel: null,
    disabled: false,
    label: "",
  }));
  // The menu joins the bar once its trigger is in the page, so the bar can read
  // its menus in document order.
  useIsomorphicLayoutEffect(() => (bar === null ? undefined : bar.join(barEntry)), [bar, barEntry]);
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = bar === null ? controlledOpen ?? uncontrolledOpen : bar.isOpen(barEntry.token);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const [ctrlAnchor, setCtrlAnchor] = useState<PositionAnchor | null>(() =>
    overlayCtrl?._getState().anchor ?? null,
  );
  const [payload, setPayload] = useState<unknown>(() => overlayCtrl?._getState().payload);
  const [ctxTriggerEl, setCtxTriggerEl] = useState<HTMLElement | null>(null);
  const triggerId = useId();
  const [triggerElementId, setTriggerElementId] = useState<string | undefined>(undefined);
  const checkboxStateRef = useRef<Map<string, boolean>>(new Map());
  const radioStateRef = useRef<Map<string, string>>(new Map());

  const registerTrigger = (element: HTMLButtonElement | null): void => {
    trigger.current = element;
    if (element !== null && element.id !== "") {
      setTriggerElementId(element.id);
    }
  };
  const registerContextTrigger = (element: HTMLElement | null): void => {
    setCtxTriggerEl((prev) => (prev === element ? prev : element));
  };
  const effectiveAnchor = ctrlAnchor ?? trigger.current;
  const setOpenState = (
    next: boolean,
    reason: string,
    details: ChangeDetails<string> = createDetails({ reason }),
  ): void => {
    onOpenChange?.(next, details);
    if (controlledOpen === undefined) {
      if (details.canceled) return;
      setUncontrolledOpen(next);
    }
    overlayCtrl?._setState({ open: next, payload, anchor: effectiveAnchor });
    if (!next) {
      overlayCtrl?._resolve(reason);
    }
  };
  const [focusOnOpen, setFocusOnOpen] = useState<"first" | "last">("first");
  const toggle = (event?: Event): void => {
    if (bar !== null) {
      bar.press(barEntry.token);
      return;
    }
    setFocusOnOpen("first");
    setOpenState(!open, "imperative", createDetails({ reason: "trigger-press", ...(event ? { event } : {}) }));
  };
  const openAt = (edge: "first" | "last"): void => {
    if (bar !== null) {
      bar.openAt(barEntry.token, edge);
      return;
    }
    setFocusOnOpen(edge);
    if (!open) {
      setOpenState(true, "trigger");
    }
  };
  const handleOpenChange = (next: boolean, details: ChangeDetails<string>): void => {
    // In a bar the open value is the bar's: the menu only reports that it closed
    // itself, whether a choice, Escape, Tab or a press outside did it.
    if (bar !== null) {
      onOpenChange?.(next, details);
      if (!next) {
        bar.reportClose(barEntry.token);
      }
      return;
    }
    setOpenState(next, next ? "trigger" : "dismiss", details);
  };

  const latestRef = useRef({ open, payload, effectiveAnchor, setOpenState });
  latestRef.current = { open, payload, effectiveAnchor, setOpenState };
  useEffect(() => {
    if (!overlayCtrl) return;
    const applyOpen = (willOpen: boolean, options?: OverlayOpenOptions): void => {
      const optionAnchor = options?.anchor ?? null;
      if (optionAnchor !== null) setCtrlAnchor(optionAnchor);
      const nextPayload =
        options && "payload" in options ? options.payload : latestRef.current.payload;
      if (options && "payload" in options) setPayload(nextPayload);
      const nextAnchor = optionAnchor ?? latestRef.current.effectiveAnchor;
      overlayCtrl._setState({ open: willOpen, payload: nextPayload, anchor: nextAnchor });
      latestRef.current.setOpenState(willOpen, "imperative");
    };
    return overlayCtrl._attach({
      open: (options) => applyOpen(true, options),
      close: (_ret, reason = "imperative") => {
        latestRef.current.setOpenState(false, reason);
      },
      toggle: (options) => applyOpen(!latestRef.current.open, options),
    });
  }, [overlayCtrl]);

  return (
    <MenuContext.Provider
      value={{
        open,
        triggerId,
        triggerElementId,
        toggle,
        openAt,
        focusOnOpen: bar === null ? focusOnOpen : bar.focusOnOpen(barEntry.token),
        bar,
        barEntry,
        defaultPlacement: bar?.placement ?? "bottom-start",
        registerTrigger,
        registerContextTrigger,
        anchor: () => {
          const current = ctrlAnchor ?? trigger.current ?? undefined;
          return typeof current === "function" ? current() : current;
        },
        contextTrigger: ctxTriggerEl,
        payload,
        onOpenChange: handleOpenChange,
        onAction,
        label: label ?? "",
        placement: pickPlacement(props),
        closeOnSelect: closeOnSelect ?? true,
        loop,
        // A bar's other triggers take the press that leaves its open menu.
        modal: modal ?? (bar === null ? "pointer" : false),
        presentation: presentation === "sheet" || (presentation === "auto" && sheetScreen) ? "sheet" : "popover",
        hoverDelay: hoverDelay ?? 120,
        schedule,
        controller: primitiveCtrl,
        checkboxState: checkboxStateRef.current,
        radioState: radioStateRef.current,
        onCheckedChange,
        onChange,
      }}
    >
      {children}
    </MenuContext.Provider>
  );
}
Menu.displayName = "Menu";

// Decoration, kept out of an item's label: see `asDecoration`.
asItemIcon(MenuItemIcon);
asDecoration(MenuItemIndicator);

/** Renders this list's data with its own parts, for custom layouts. */
export function MenuItems({ items }: { readonly items: readonly ListDataItem[] }) {
  return ListItems({
    items,
    parts: {
      Item: MenuItem,
      Group: MenuGroup,
      GroupLabel: MenuGroupLabel,
      Separator: MenuSeparator,
    } satisfies ListParts,
  });
}


/** The arrow drawn beside a submenu item. */
export function MenuArrow(props: ComponentPropsWithoutRef<"span">) {
  return createElement("span", {
    "aria-hidden": "true",
    "data-part": "arrow",
    "data-slot": "menu-arrow",
    ...props,
  });
}

/** The shortcut hint drawn beside a menu item. */
export function MenuShortcut(props: ComponentPropsWithoutRef<"span">) {
  return createElement("span", {
    "aria-hidden": "true",
    "data-slot": "menu-shortcut",
    "data-menu-shortcut": "",
    ...props,
  });
}

// Compatibility names for this entry.
export * from "./compat/menu";
