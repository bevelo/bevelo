// A compound menu for React: JSX parts in, the kit's `menu` items out.
//
// The reference kit's React menu is compound. This file is that surface and
// only that surface: the panel, its roving focus, submenu hovers, checkable
// items and dismissal all belong to @ui-kit/core's `menu`, which the root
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
// 3. Labels are text. The core model's `label` is `string` (it is also the
//    accessible name and the typeahead haystack), so a JSX label such as
//    <MenuItem value="bold"><strong>Bold</strong> text</MenuItem> is flattened
//    to "Bold text". The parts keep accepting ReactNode for labels because that
//    is what a host writes; the flattening is the documented conversion, and
//    the icon slot is the place for markup, which the core model does accept as
//    description children (so icons go through `toChildren`).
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
//    Escape closes the topmost level, Tab leaves), so the trigger adds no
//    keydown handler: a native button already turns Enter/Space into a click,
//    and a second keyboard path would toggle twice.
// 7. `render` is on the one part that owns a host-visible element: MenuTrigger.
//    The render function receives the same bag the generated wrappers' render
//    path hands out - the kit's attributes translated through reactAttributes,
//    the ref that registers the anchor, the click that toggles, and the
//    trigger's children - and decides the tag. Removing the button does not
//    remove the contract: the props still carry the ARIA and the activation, but
//    the host now owns the keyboard behaviour a native button used to supply
//    (Enter/Space produce a click), which is why the prop's documentation says
//    so. MenuSubTrigger has no render on purpose: core builds the submenu's row
//    inside its own panel, so there is no element in this layer to replace. The
//    panels are core DOM for the same reason, and their prop types say that
//    instead of accepting a function nothing would call.
//
// @stable — follows semver.

import {
  Fragment,
  createContext,
  isValidElement,
  useContext,
  useId,
  useRef,
  useState,
} from "react";
import type {
  ComponentPropsWithoutRef,
  ReactElement,
  ReactNode,
  Ref,
} from "react";
import type {
  AttrValue,
  MenuItem as MenuItemData,
  MenuItemKind,
  Placement,
  Schedule,
} from "@ui-kit/core";
import { Menu as MenuSurface } from "../menu";
import { toChildren } from "../children";
import { reactAttributes } from "../describe";
import { renderElement } from "../primitive";
import type { PartElementProps, PartHostProps, PrimitiveState, RenderProp } from "../primitive";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** What identifies a part while children are being walked. */
type PartType =
  | typeof MenuItem
  | typeof MenuItemGroup
  | typeof MenuSeparator
  | typeof MenuGroup
  | typeof MenuGroupLabel
  | typeof MenuContent
  | typeof MenuSub
  | typeof MenuSubTrigger
  | typeof MenuSubContent
  | typeof MenuTrigger;

/** The root's props. */
export interface MenuProps {
  /** The trigger and the panel's parts; only the parts are read. */
  readonly children?: ReactNode;
  /** Reports an activated command by its value. */
  readonly onAction?: ((value: string) => void) | undefined;
  /** The host's value. A present value makes the open state controlled. */
  readonly open?: boolean | undefined;
  /** What is open when the host does not control it. */
  readonly defaultOpen?: boolean | undefined;
  /** Reported whenever the open value changes, whoever changed it. */
  readonly onOpenChange?: ((open: boolean) => void) | undefined;
  /** Accessible name of the panel. */
  readonly label?: string | undefined;
  /** Preferred side for the panel; flips when there is no room. */
  readonly placement?: Placement | undefined;
  /** Whether activating a command closes the panel. Defaults to true. */
  readonly closeOnSelect?: boolean | undefined;
  /** How long a hover waits before a submenu opens, in milliseconds. */
  readonly hoverDelay?: number | undefined;
  /** The clock hover intent and typeahead run on. Defaults to setTimeout. */
  readonly schedule?: Schedule | undefined;
}

/** Props of the trigger button: the button's own props, with the parts' content. */
export interface MenuTriggerProps extends Omit<ComponentPropsWithoutRef<"button">, "type"> {
  readonly children?: ReactNode;
  readonly ref?: Ref<HTMLButtonElement> | undefined;
  /**
   * Replaces the trigger button with the host's own element.
   *
   * It receives the primitive layer's part props - the kit's ARIA
   * (`aria-haspopup`, `aria-expanded`, `aria-disabled`), `data-state`,
   * `type="button"`, the ref that registers the menu's anchor and the click that
   * toggles the panel - plus the trigger's children, and decides the tag. The
   * state is the primitive layer's snapshot, so `open`/`expanded`/`state` read
   * the same value the panel is driven by.
   *
   * What the host takes on by replacing the button is the keyboard: Enter and
   * Space reach a click because the element is a native button, so a host that
   * renders an `<a>` or a `<div>` has to make it focusable and activate it.
   * The kit keeps everything it owns - ARIA, the toggle and the anchor.
   */
  readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
}

/**
 * Props of the panel content marker. The root reads its children.
 *
 * No `render`: the panel is core's DOM. Core creates the `role="menu"` element,
 * keeps it in the layer root and patches it as the model changes, so there is no
 * element here for a host to replace. Changing the panel's element is a core
 * change, not a compound-layer one.
 */
export interface MenuContentProps {
  readonly children?: ReactNode;
}

/** Props of one command. */
export interface MenuItemProps {
  /** What onAction reports; also the item's data model id. */
  readonly value: string;
  readonly children?: ReactNode;
  /** Defaults to "item". Checkbox and radio items report their state. */
  readonly kind?: "item" | "checkbox" | "radio" | undefined;
  /** The checked state of a checkbox or radio item. */
  readonly checked?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  /** Shortcut hint rendered after the label. */
  readonly shortcut?: string | undefined;
  /** Content rendered before the label, converted with toChildren. */
  readonly icon?: ReactNode;
}

/** Props of a group of related commands. */
export interface MenuGroupProps {
  /** Visible and accessible name. A MenuGroupLabel child is read when absent. */
  readonly label?: string | undefined;
  readonly children?: ReactNode;
}

/** Props of the group's label marker, for a JSX label. */
export interface MenuGroupLabelProps {
  readonly children?: ReactNode;
}

/** Props of a separator marker. */
export type MenuSeparatorProps = Record<string, never>;

/** Props of a submenu: a trigger and its content. */
export interface MenuSubProps {
  readonly children?: ReactNode;
}

/**
 * Props of the command that opens a submenu.
 *
 * No `render`: this part is a model entry, not an element. Core builds the
 * submenu's row inside its own panel from the data this part describes (label,
 * icon, disabled) along with the item's own markup, so there is no host-visible
 * element in this layer to replace - a `render` here would be a function nothing
 * calls. A host that needs different submenu-trigger markup needs it in core.
 */
export interface MenuSubTriggerProps {
  /** What onAction would report for the submenu (the core model's id). */
  readonly value: string;
  readonly children?: ReactNode;
  readonly icon?: ReactNode;
}

/**
 * Props of a submenu's content marker.
 *
 * No `render`, for the same reason as MenuContent: the submenu panel is core's
 * DOM, built when the submenu opens.
 */
export interface MenuSubContentProps {
  readonly children?: ReactNode;
}

// ---------------------------------------------------------------------------
// The root's context: trigger registration plus the one open value.
// ---------------------------------------------------------------------------

interface MenuRoot {
  readonly open: boolean;
  readonly triggerId: string;
  readonly toggle: () => void;
  readonly registerTrigger: (element: HTMLButtonElement | null) => void;
}

const MenuContext = createContext<MenuRoot | null>(null);

function useMenuRoot(part: string): MenuRoot {
  const root = useContext(MenuContext);
  if (root === null) {
    throw new Error(`<${part}> must be rendered inside <Menu>.`);
  }
  return root;
}

// ---------------------------------------------------------------------------
// Reading children
// ---------------------------------------------------------------------------

/** One item read out of the tree, with the id counter for generated entries. */
interface Walk {
  readonly next: () => string;
}

/**
 * Flattens a ReactNode label to its text.
 *
 * The core model's labels are text — the accessible name and the typeahead
 * haystack are that string — so markup inside a label contributes only its
 * text content. A non-text child (an element with no children) contributes
 * nothing; it is not an error, because "label" is not a slot the kit renders as
 * children.
 */
function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") {
    return "";
  }
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map((child) => textOf(child as ReactNode)).join("");
  }
  if (isValidElement(node)) {
    return textOf((node.props as { children?: ReactNode }).children);
  }
  return "";
}

/** The core model's kind for a MenuItem's `kind` prop. */
function itemKind(kind: MenuItemProps["kind"]): MenuItemKind {
  if (kind === "checkbox" || kind === "radio") {
    return kind;
  }
  return "item";
}

/** Converts an icon slot to the description children the model takes. */
function iconChildren(icon: ReactNode): readonly import("@ui-kit/core").Child[] | undefined {
  if (icon === null || icon === undefined || icon === false) {
    return undefined;
  }
  const converted = toChildren(icon);
  return converted.length === 0 ? undefined : converted;
}

/** The element with the given part type, through fragments and arrays. */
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

/** Appends one MenuItem's model entry, or nothing when it has no usable value. */
function readItem(props: Record<string, unknown>): MenuItemData | undefined {
  const value = props["value"];
  if (typeof value !== "string" || value === "") {
    return undefined;
  }
  const kind = itemKind(props["kind"] as MenuItemProps["kind"]);
  const icon = iconChildren(props["icon"] as ReactNode);
  const checked = props["checked"];
  const shortcut = props["shortcut"];
  return {
    id: value,
    label: textOf(props["children"] as ReactNode),
    kind,
    ...(props["disabled"] === true ? { disabled: true } : {}),
    ...(typeof shortcut === "string" && shortcut !== "" ? { shortcut } : {}),
    ...(icon ? { icon } : {}),
    ...(kind !== "item" && checked !== undefined ? { checked: checked === true } : {}),
  };
}

/** Appends one group's model entry; its label is a prop or a MenuGroupLabel. */
function readGroup(
  props: Record<string, unknown>,
  walk: Walk,
): MenuItemData {
  const content = props["children"] as ReactNode;
  const labelProp = props["label"];
  const labelPart = findPart(content, MenuGroupLabel);
  const label =
    typeof labelProp === "string" && labelProp !== ""
      ? labelProp
      : labelPart
        ? textOf(labelPart.props["children"] as ReactNode)
        : "";
  const children: MenuItemData[] = [];
  appendParts(content, children, walk);
  return {
    id: walk.next(),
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
  const value = trigger.props["value"];
  if (typeof value !== "string" || value === "") {
    return undefined;
  }
  const panel = findPart(content, MenuSubContent);
  const children: MenuItemData[] = [];
  if (panel) {
    appendParts(panel.props["children"] as ReactNode, children, walk);
  }
  const icon = iconChildren(trigger.props["icon"] as ReactNode);
  return {
    id: value,
    label: textOf(trigger.props["children"] as ReactNode),
    kind: "submenu",
    ...(icon ? { icon } : {}),
    ...(trigger.props["disabled"] === true ? { disabled: true } : {}),
    children,
  };
}

/**
 * Walks a part tree once, in document order, appending model entries.
 *
 * MenuContent is transparent (it is the panel, not an entry), fragments and
 * arrays are flattened, and any other element is ignored: the parts are the
 * whole language, and a wrapper the host invented cannot be represented in the
 * model. Nothing is mounted from this walk; it is pure description.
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
  if (type === MenuContent) {
    appendParts(element.props["children"] as ReactNode, into, walk);
    return;
  }
  if (type === MenuItem) {
    const item = readItem(element.props);
    if (item) {
      into.push(item);
    }
    return;
  }
  if (type === MenuSeparator) {
    into.push({ id: walk.next(), label: "", kind: "separator" });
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
function readItems(children: ReactNode): MenuItemData[] {
  let generated = 0;
  const walk: Walk = {
    next: () => {
      generated += 1;
      return "menu-part-" + String(generated);
    },
  };
  const items: MenuItemData[] = [];
  appendParts(children, items, walk);
  return items;
}

// ---------------------------------------------------------------------------
// The parts
// ---------------------------------------------------------------------------

/** A command. Renders nothing; the root reads it into the model. */
export function MenuItem(_props: MenuItemProps): ReactNode {
  return null;
}
MenuItem.displayName = "MenuItem";

/** A separator. Renders nothing; the root reads it into the model. */
export function MenuSeparator(_props: MenuSeparatorProps): ReactNode {
  return null;
}
MenuSeparator.displayName = "MenuSeparator";

/** A group of commands. Renders nothing; the root reads it into the model. */
export function MenuGroup(_props: MenuGroupProps): ReactNode {
  return null;
}
MenuGroup.displayName = "MenuGroup";

/** A group's JSX label. Renders nothing; MenuGroup reads its text. */
export function MenuGroupLabel(_props: MenuGroupLabelProps): ReactNode {
  return null;
}
MenuGroupLabel.displayName = "MenuGroupLabel";

/** The group under the reference kit's other name for it. */
export const MenuItemGroup = MenuGroup;

/** The panel content marker. Renders nothing; the root reads through it. */
export function MenuContent(_props: MenuContentProps): ReactNode {
  return null;
}
MenuContent.displayName = "MenuContent";

/** A submenu. Renders nothing; the root reads its trigger and content. */
export function MenuSub(_props: MenuSubProps): ReactNode {
  return null;
}
MenuSub.displayName = "MenuSub";

/** The command that opens a submenu. Renders nothing; MenuSub reads it. */
export function MenuSubTrigger(_props: MenuSubTriggerProps): ReactNode {
  return null;
}
MenuSubTrigger.displayName = "MenuSubTrigger";

/** A submenu's content marker. Renders nothing; MenuSub reads through it. */
export function MenuSubContent(_props: MenuSubContentProps): ReactNode {
  return null;
}
MenuSubContent.displayName = "MenuSubContent";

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

/** The trigger's click handler, as React types it for a button. */
type TriggerClick = NonNullable<ComponentPropsWithoutRef<"button">["onClick"]>;

/**
 * The state a render function reads for a trigger.
 *
 * A trigger is not a core component - there is no machine whose description
 * could be snapshotted - so the two facts the element carries are the root's
 * open value and the host's `disabled`. The shape is the primitive layer's on
 * purpose: a host writes one render function for a kit trigger and a generated
 * wrapper alike, and reads `state.open`/`state.disabled` in both.
 */
function triggerState(open: boolean, disabled: boolean): PrimitiveState {
  return {
    state: open ? "open" : "closed",
    disabled,
    pending: false,
    busy: false,
    open,
    pressed: false,
    checked: false,
    selected: false,
    expanded: open,
    value: undefined,
  };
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
 * the generated wrappers' render path uses).
 */
export function MenuTrigger(props: MenuTriggerProps): ReactElement {
  const root = useMenuRoot("MenuTrigger");
  const { ref: forwardedRef, id, disabled, children, onClick, render, ...rest } = props;
  const setRef = (element: HTMLButtonElement | null): void => {
    root.registerTrigger(element);
    assignRef(forwardedRef, element);
  };
  // The kit's own attributes, spelled the way the description channel spells
  // them: reactAttributes turns them into React props, so a render function
  // receives the names React writes (and the server path spells them the same
  // way) rather than a second, hand-maintained list.
  const attrs: Record<string, AttrValue> = {
    type: "button",
    id: id ?? root.triggerId,
    "aria-haspopup": "menu",
    "aria-expanded": root.open ? "true" : "false",
    ...(disabled === true ? { "aria-disabled": "true", "data-disabled": "" } : {}),
    "data-state": root.open ? "open" : "closed",
  };
  const handleClick: TriggerClick = (event) => {
    if (!disabled) {
      root.toggle();
    }
    onClick?.(event);
  };
  // The host's own props go under the kit's, exactly as the JSX spread did
  // (kit attributes were written after the spread): a host can restyle the
  // trigger, not redefine what it announces.
  const part: PartHostProps<PrimitiveState> = {
    ...rest,
    ...reactAttributes("button", attrs),
    ref: setRef,
    onClick: handleClick,
    children,
  };
  return renderElement(
    "button",
    part,
    render,
    triggerState(root.open, disabled === true),
  ) as ReactElement;
}
MenuTrigger.displayName = "MenuTrigger";

// ---------------------------------------------------------------------------
// The root
// ---------------------------------------------------------------------------

/**
 * The compound menu.
 *
 * It owns the one open boolean (the host's when `open` is present, its own
 * otherwise), walks its children into the core model, and mounts the real menu
 * component with the trigger as its anchor. It renders a fragment plus that
 * mounted component only: the compound parts contribute no wrapping element.
 */
export function Menu(props: MenuProps): ReactElement {
  const {
    children,
    onAction,
    open: controlledOpen,
    defaultOpen = false,
    onOpenChange,
    label,
    placement,
    closeOnSelect,
    hoverDelay,
    schedule,
  } = props;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = controlledOpen ?? uncontrolledOpen;
  const trigger = useRef<HTMLButtonElement | null>(null);
  const triggerId = useId();
  const items = readItems(children);

  const registerTrigger = (element: HTMLButtonElement | null): void => {
    trigger.current = element;
  };
  const toggle = (): void => {
    const next = !open;
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  };
  // The menu's own closes (select, Escape, outside press, Tab) land here too,
  // so one handler keeps the trigger's aria-expanded and the panel in step.
  const handleOpenChange = (next: boolean): void => {
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  };

  return (
    <MenuContext.Provider value={{ open, triggerId, toggle, registerTrigger }}>
      {children}
      <MenuSurface
        anchor={() => trigger.current ?? undefined}
        items={items}
        open={open}
        onOpenChange={handleOpenChange}
        onSelect={(value) => {
          onAction?.(value);
        }}
        label={label ?? ""}
        placement={placement ?? "bottom-start"}
        closeOnSelect={closeOnSelect ?? true}
        hoverDelay={hoverDelay ?? 120}
        {...(schedule ? { schedule } : {})}
      />
    </MenuContext.Provider>
  );
}
Menu.displayName = "Menu";
