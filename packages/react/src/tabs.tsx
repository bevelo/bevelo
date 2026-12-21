/**
 * @stable
 */
import {
  Fragment,
  createContext,
  createElement,
  isValidElement,
  useContext,
  useMemo,
  useState,
} from "react";
import type {
  CSSProperties,
  ReactElement,
  ReactNode,
  Ref,
} from "react";
import { tabsPrimitive } from "@bevelo/core/primitives/tabs";
import type {
  PrimitiveTabsApi,
  PrimitiveTabsChangeReason,
  PrimitiveTabsItem,
  PrimitiveTabsOptions,
  PrimitiveTabsState,
} from "@bevelo/core/primitives/tabs";
import type { ChangeDetails, TabItem } from "@bevelo/core";
import { descriptionNodes } from "./describe";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { useIsomorphicLayoutEffect } from "./primitive";
import type { PartElementProps, PartHostProps, PrimitiveState, RenderProp } from "./primitive";
import { asItemIcon, hasItemIcon, iconNode } from "./compound-helpers";
import { useCollection, useCollectionItem } from "./compound-registry";
import type { CollectionEntry, RegisterEntry } from "./compound-registry";

export type TabsApi = PrimitiveTabsApi;

/** Creates an imperative controller for a `Tabs` instance. */
export function createTabsController(): Controller<TabsApi> {
  return createController<TabsApi>();
}

// The headless path for the tabs.
//
// The primitive owns the selection (controlled and uncontrolled, the fallback to
// the first enabled tab, the report), the roving tab stop, the movement model
// (arrows, Home/End, wrap, disabled skipping, the reading direction), the
// activation direction and the ids. This wrapper owns every element: it renders
// the tablist and the tabs, it places the panels, and it moves DOM focus after
// the primitive has moved the tab stop — the one thing a DOM-free kernel cannot
// do.
//
// Two surfaces:
//
// - `Tabs` without children is the whole component: the tablist and the panels
//   are built from `items`.
// - `Tabs` with children is only the composition root — an instance published to
//   the parts below, rendering no element of its own — so the host decides where
//   the tablist, the tabs and the panels are. The tabs the parts name are the
//   primitive's items, which is what lets `<TabsTab value="billing">` resolve the
//   element the primitive describes for it.
//
// Unknown props land on the root (`data-*`/`aria-*`) and `ref` chains rather
// than replacing.

type TabsHandle = HeadlessHandle<
  PrimitiveTabsOptions,
  PrimitiveTabsState,
  PrimitiveTabsApi
>;

/**
 * The empty item list. A shared constant, because a fresh `[]` on every render
 * would read as an option change to the kernel and re-render forever.
 */
const NO_ITEMS: readonly PrimitiveTabsItem[] = [];

/** Props for `Tabs` (the whole component). */
export type TabsProps = {
  /** The host's selected value. A present value makes the tabs controlled. */
  value?: string | null | undefined;
  /** What is selected when the host does not control it. */
  defaultValue?: string | null;
  orientation?: "horizontal" | "vertical";
  activationMode?: "automatic" | "manual";
  /** Whether every panel stays mounted, with the inactive ones hidden. */
  mountAllPanels?: boolean;
  /** Disables the whole tablist. */
  disabled?: boolean;
  /**
   * Runs when the selection wants to change, before it does. `details.reason`
   * says why and `details.cancel()` keeps the current tab.
   */
  onChange?: (value: string, details: ChangeDetails<PrimitiveTabsChangeReason>) => void;
  /** Imperative controller handle. */
  controller?: Controller<TabsApi> | undefined;
  /** The tabs, in render order. */
  items?: readonly TabItem[];
  /** Id prefix for the tab and panel ids; a generated one is used when absent. */
  id?: string;
  /** Accessible name of the tablist. */
  label?: string;
  /** Publishes the measured indicator inside the tablist. */
  indicator?: boolean;
  className?: string;
  style?: CSSProperties;
  /** Replace the root element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The root element. */
  ref?: Ref<HTMLElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/**
 * The props a composed tabs takes: the whole component's props, plus the parts
 * the host places itself.
 *
 * `items` is optional here: the parts name their tabs, so the list of items is
 * read off the parts when the host passes none. An explicit `items` still wins,
 * for a tablist whose panel content is a description tree or whose labels the
 * primitive's items carry.
 */
export interface ComposedTabsProps extends TabsProps {
  children?: ReactNode;
}

/** The props one tabs part accepts; `className` may be a function of the part's state. */
export type TabsPartProps = {
  [key: string]: unknown;
  className?: string | ((state: PrimitiveState) => string) | undefined;
  style?: CSSProperties | undefined;
  children?: PartHostProps<PrimitiveState>["children"];
  render?: PartHostProps<PrimitiveState>["render"];
};

/** A tab or panel part names its tab by value. */
export interface TabsNamedPartProps extends TabsPartProps {
  /** The `items` value this part stands for. */
  readonly value?: string | undefined;
}

/** Props of a panel: the named part, and whether it stays mounted while inactive. */
export interface TabsPanelProps extends TabsNamedPartProps {
  /**
   * Keeps the panel mounted while it is inactive, hidden and inert, even when the
   * root sets `mountAllPanels={false}`. Its content keeps its state across tabs.
   */
  readonly keepMounted?: boolean | undefined;
}

/** A panel as the composition root collects it. */
interface PanelEntry extends CollectionEntry {
  readonly keepMounted: boolean;
}

/** The primitive options for a props object. */
function tabsOptions(
  props: TabsProps,
  items: readonly PrimitiveTabsItem[],
  followHover = false,
): Partial<PrimitiveTabsOptions> {
  const resolvedValue = props.value === null ? "" : props.value;
  return {
    ...(resolvedValue === undefined ? {} : { value: resolvedValue }),
    defaultValue: props.defaultValue ?? "",
    orientation: props.orientation ?? "horizontal",
    activationMode: props.activationMode ?? "automatic",
    mountAllPanels: props.mountAllPanels !== false,
    disabled: props.disabled === true,
    items,
    ...(props.id === undefined ? {} : { id: props.id }),
    label: props.label ?? "",
    indicator: props.indicator === true,
    changeDetails: true,
    bindPanels: true,
    focusableWhenDisabled: true,
    indicatorVariables: true,
    indicatorFollowHover: followHover,
    ...(props.onChange === undefined ? {} : { onChange: props.onChange }),
  };
}

/** One item's tab: the icon slot (when the item has one) and the label. */
function TabRow(props: {
  readonly handle: TabsHandle;
  readonly index: number;
  readonly item: PrimitiveTabsItem;
}): ReactNode {
  const { handle, index, item } = props;
  const icon = usePart(
    handle,
    "icon",
    { children: item.icon === undefined ? undefined : descriptionNodes(item.icon) },
    undefined,
    { index },
  );
  return usePart(
    handle,
    "tab",
    {
      // A tab with no icon is the label alone; with one, the icon element sits
      // before the words.
      children: icon === null ? item.label : createElement(Fragment, null, icon, item.label),
    },
    undefined,
    { index },
  );
}

/** One item's panel: the host's description content, or an empty panel. */
function PanelRow(props: {
  readonly handle: TabsHandle;
  readonly index: number;
  readonly item: PrimitiveTabsItem;
}): ReactNode {
  const { handle, index, item } = props;
  return usePart(
    handle,
    "panel",
    { children: item.content === undefined ? undefined : descriptionNodes(item.content) },
    undefined,
    { index },
  );
}

/** The whole component: the tablist and the panels, built from `items`. */
function TabsWhole(props: ComposedTabsProps): ReactElement {
  const {
    value: _value,
    defaultValue: _defaultValue,
    orientation: _orientation,
    activationMode: _activationMode,
    mountAllPanels: _mountAllPanels,
    disabled: _disabled,
    onChange: _onChange,
    controller,
    items = NO_ITEMS,
    id: _id,
    label: _label,
    indicator: _indicator,
    className,
    style,
    render,
    ref,
    children: _children,
    ...element
  } = props;

  const handle = usePrimitive(tabsPrimitive, tabsOptions(props, items));
  useControllerAttach(controller, handle.api);

  const tabs = items.map((item, index) =>
    createElement(TabRow, { key: item.value, handle, index, item }),
  );
  const indicator = usePart(handle, "indicator", {}) as ReactNode;
  const list = usePart(
    handle,
    "list",
    {
      children: createElement(Fragment, null, tabs, indicator),
    },
  );
  const panels = items.map((item, index) =>
    createElement(PanelRow, { key: "panel:" + item.value, handle, index, item }),
  );

  return usePart(
    handle,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(Fragment, null, list, panels),
    },
    render,
  ) as ReactElement;
}

/** What the parts below a composition root read. */
interface TabsScope {
  readonly handle: TabsHandle;
  readonly items: readonly PrimitiveTabsItem[];
  /** Absent when the host passes `items`: the parts then name items, they do not make them. */
  readonly registerTab: RegisterEntry<PrimitiveTabsItem> | undefined;
  readonly registerPanel: RegisterEntry<PanelEntry>;
  readonly mountAllPanels: boolean;
  /** A TabsIndicator's `followHover`, which the primitive reads as an option. */
  readonly setFollowHover: (follow: boolean) => void;
}

const TabsScopeContext = /* @__PURE__ */ createContext<TabsScope | null>(null);

/**
 * The tabs a composed tree names, as the primitive's item model.
 *
 * A part carries what it knows: the value it stands for and whether it is
 * disabled. The label is the part's children, which the part renders itself, so
 * the item's label stays empty — the tab element is given the host's content and
 * that content wins. Panels need no entry beyond their tab.
 *
 * The walk is the list on the first render (the ids, the selection fallback
 * and the tab stop come from it, a server render included). It reads through
 * any element's children (a nested Tabs aside); a TabsTab rendered by a host
 * component is out of its sight and registers itself once mounted.
 */
function itemsFromParts(node: ReactNode): { items: PrimitiveTabsItem[]; panels: PanelEntry[] } {
  const items: PrimitiveTabsItem[] = [];
  const panels: PanelEntry[] = [];
  const visit = (child: ReactNode): void => {
    if (Array.isArray(child)) {
      for (const entry of child) {
        visit(entry as ReactNode);
      }
      return;
    }
    if (!isValidElement(child)) {
      return;
    }
    if (child.type === TabsTab) {
      const props = child.props as { value?: unknown; disabled?: unknown };
      if (typeof props.value === "string" && !items.some((item) => item.value === props.value)) {
        items.push(tabEntry(props.value, props.disabled));
      }
      return;
    }
    if (child.type === TabsPanel) {
      const props = child.props as { value?: unknown; keepMounted?: unknown };
      if (typeof props.value === "string") {
        panels.push({ value: props.value, keepMounted: props.keepMounted === true });
      }
    }
    if (child.type === Tabs) {
      return;
    }
    visit((child.props as { children?: ReactNode }).children);
  };
  visit(node);
  return { items, panels };
}

/** The items with `keepMounted` set on the ones whose panel asks for it. */
function markKeptItems(
  items: readonly PrimitiveTabsItem[],
  kept: readonly string[],
): readonly PrimitiveTabsItem[] {
  if (kept.length === 0) return items;
  return items.map((item) =>
    kept.includes(item.value) ? { ...item, keepMounted: true } : item,
  );
}

function tabEntry(value: string, disabled: unknown): PrimitiveTabsItem {
  return { value, label: "", disabled: disabled === true };
}

function missingItem(part: string, value: string, items: readonly PrimitiveTabsItem[]): string {
  const known = items.map((item) => item.value).join(", ");
  return "<" + part + ' value="' + value + '">: no item has that value. The items are: ' + (known || "none") + ".";
}

/** The composition root: an instance published to the parts, no element of its own. */
function TabsComposition(props: ComposedTabsProps): ReactElement {
  const { children, items: given } = props;
  const walked = useMemo(() => itemsFromParts(children), [children]);
  const tabs = useCollection(walked.items);
  const panels = useCollection(walked.panels);
  const hostItems = given !== undefined && given.length > 0 ? given : undefined;
  // The panels that keep themselves mounted reach the primitive as item flags.
  const keptKey = panels.items
    .filter((panel) => panel.keepMounted)
    .map((panel) => panel.value)
    .join("\u0000");
  const items = useMemo(
    () => markKeptItems(hostItems ?? tabs.items, keptKey === "" ? [] : keptKey.split("\u0000")),
    [hostItems, tabs.items, keptKey],
  );
  // A panel that names no tab is a wiring mistake; it is checked once every
  // part of this commit has registered, so a tab inside a host component counts.
  const [wiringError, setWiringError] = useState<string | undefined>(undefined);
  useIsomorphicLayoutEffect(() => {
    const known = hostItems ?? tabs.current();
    const stray = panels.current().find((panel) => !known.some((item) => item.value === panel.value));
    setWiringError(stray === undefined ? undefined : missingItem("TabsPanel", stray.value, known));
  });
  if (wiringError !== undefined) throw new Error(wiringError);
  // The indicator part is published whenever parts are composed: it renders
  // only where a TabsIndicator asks for it.
  const [followHover, setFollowHover] = useState(false);
  const handle = usePrimitive(
    tabsPrimitive,
    tabsOptions({ ...props, indicator: true }, items, followHover),
  );
  useControllerAttach(props.controller, handle.api);
  return createElement(
    TabsScopeContext.Provider,
    {
      value: {
        handle,
        items,
        registerTab: hostItems === undefined ? tabs.register : undefined,
        registerPanel: panels.register,
        mountAllPanels: props.mountAllPanels !== false,
        setFollowHover,
      },
    },
    createElement("div", { "data-slot": "tabs", style: { display: "contents" } }, children),
  );
}

function useTabsScope(part: string): TabsScope {
  const scope = useContext(TabsScopeContext);
  if (scope === null) {
    throw new Error(
      "<" +
        part +
        "> must be rendered inside <Tabs> (the composition root that creates the instance).",
    );
  }
  return scope;
}

/**
 * The index of the item a part names.
 *
 * The parts are the same elements the primitive describes per item — one tab and
 * one panel per item — so the item's position is what identifies the part. A
 * value that names no item is a wiring mistake with no honest fallback, and it
 * says which value it was.
 */
function itemIndex(
  part: string,
  items: readonly PrimitiveTabsItem[],
  value: string | undefined,
): number {
  if (value === undefined) {
    throw new Error(
      "<" + part + "> needs the value of the item it renders, e.g. <" + part + ' value="billing">.',
    );
  }
  const index = items.findIndex((item) => item.value === value);
  if (index === -1) {
    throw new Error(missingItem(part, value, items));
  }
  return index;
}

/**
 * Tabs, composed out of the parts the host places.
 *
 * Without children this is the whole component: the tablist and the panels are
 * built from `items`. With children it is only the composition root — an
 * instance, published to the parts below, that renders no element of its own —
 * so the host decides where the tablist, the tabs and the panels are. The tabs
 * the parts name are the primitive's items, which is what lets
 * `<TabsTab value="billing">` resolve the element the primitive describes for it.
 */
export function Tabs(props: ComposedTabsProps): ReactElement {
  const { children } = props;
  if (children === undefined || children === null || typeof children === "boolean") {
    return createElement(TabsWhole, props);
  }
  return createElement(TabsComposition, props);
}

Tabs.displayName = "Tabs";

/**
 * The row of tabs: a tablist with one tab stop and arrow keys between the tabs.
 *
 * It is the `list` part, so it carries role=tablist, the orientation, the
 * accessible name and the activation direction; the host's children are the
 * tabs, in the order the selector should read them.
 */
export function TabsList(props: TabsPartProps): ReactNode {
  const { handle } = useTabsScope("TabsList");
  const { render, ...rest } = props;
  const host = hasItemIcon(props.children as ReactNode) ? { "data-has-icons": "", ...rest } : rest;
  return usePart(handle, "list", host, render);
}

/**
 * A tab: the element a press and the arrow keys act on.
 *
 * `value` names the item, so the part is the primitive's own tab element — its
 * ARIA, its data attributes and its click/keydown listeners included — and the
 * host's children replace the item's label. The wrapper adds the focus move the
 * primitive cannot make, after the primitive's own key handler.
 */
export function TabsTab({ value, children, ...props }: TabsNamedPartProps): ReactNode {
  const { handle, items, registerTab } = useTabsScope("TabsTab");
  const tabRef = useCollectionItem(
    value === undefined ? undefined : registerTab,
    tabEntry(value ?? "", props.disabled),
  );
  // A tab inside a host component has no item until its registration lands;
  // a hidden marker holds its place in document order meanwhile.
  if (registerTab !== undefined && value !== undefined && !items.some((item) => item.value === value)) {
    return createElement("span", { ref: tabRef, hidden: true });
  }
  const index = itemIndex("TabsTab", items, value);
  // `disabled` names the item's state; the element keeps aria-disabled and stays focusable.
  const { render, disabled: _disabled, ...rest } = props;
  // A host that names its tabs in `items` and leaves the part empty still gets
  // the item's label; explicit children win.
  const label = children === undefined ? items[index]?.label : children;
  return createElement(TabPart, {
    handle,
    index,
    host: {
      ...(typeof children === "function" || iconNode(children) === undefined
        ? {}
        : { "data-has-icon": "" }),
      ...rest,
      ref: tabRef,
      children: label,
    },
    render,
  });
}

/** A tab part as its own component, so a tab that has no item yet calls no part hooks. */
function TabPart(props: {
  readonly handle: TabsHandle;
  readonly index: number;
  readonly host: Record<string, unknown>;
  readonly render: PartHostProps<PrimitiveState>["render"];
}): ReactNode {
  return usePart(props.handle, "tab", props.host, props.render, { index: props.index });
}

/**
 * The panel of the tab with the same `value`, shown while that tab is selected.
 *
 * The host's children are the content. Every panel is mounted by default (the
 * tabs pattern needs each tab's aria-controls to resolve), which is also what
 * lets a part name a panel the primitive is not currently showing; a tablist with
 * `mountAllPanels={false}` only has the selected panel to give a part, so a
 * composed panel for another tab is refused with a message that says so.
 */
export function TabsPanel({ value, children, keepMounted, ...props }: TabsPanelProps): ReactNode {
  const { handle, items, registerPanel } = useTabsScope("TabsPanel");
  const keep = keepMounted === true;
  useCollectionItem(value === undefined ? undefined : registerPanel, { value: value ?? "", keepMounted: keep });
  // Its tab may still be registering; the root reports a panel no tab names.
  if (value !== undefined && !items.some((item) => item.value === value)) return null;
  return createElement(PanelPart, { handle, items, value, children, props, keepMounted: keep });
}

interface PanelPartProps {
  readonly handle: TabsHandle;
  readonly items: readonly PrimitiveTabsItem[];
  readonly value: string | undefined;
  readonly children: TabsNamedPartProps["children"];
  readonly props: TabsPartProps;
  readonly keepMounted: boolean;
}

function PanelPart({
  handle,
  items,
  value,
  children,
  props,
  keepMounted,
}: PanelPartProps): ReactNode {
  const index = itemIndex("TabsPanel", items, value);
  // Absent while its tab is not selected and `mountAllPanels` is false, or
  // while the primitive has not taken a just-registered tab yet. The part's own
  // hooks live in `MountedPanel`, so a panel that comes and goes keeps one hook
  // order.
  const current = handle.part("panel", { index });
  if (current === undefined) return null;
  // A kept panel that is inactive is hidden and also inert, so nothing inside it
  // takes focus or input while it is not shown.
  const inactiveKept = keepMounted && current.attrs["hidden"] === true;
  const panelProps: TabsPartProps = inactiveKept ? { ...props, inert: true } : props;
  // The item's description content is the fallback when the part is empty; the
  // host's own children win.
  const item = items[index];
  const content =
    children === undefined
      ? item?.content === undefined
        ? undefined
        : descriptionNodes(item.content)
      : children;
  return createElement(MountedPanel, { handle, index, props: panelProps, content });
}

function MountedPanel({
  handle,
  index,
  props,
  content,
}: {
  readonly handle: TabsHandle;
  readonly index: number;
  readonly props: TabsPartProps;
  readonly content: TabsNamedPartProps["children"];
}): ReactNode {
  const { render, ...rest } = props;
  return usePart(handle, "panel", { ...rest, children: content }, render, { index });
}

/** Icon slot inside `<TabsTab>`. */
export function TabsTabIcon({
  mirror,
  children,
  ...rest
}: import("react").ComponentPropsWithoutRef<"span"> & {
  readonly mirror?: boolean | undefined;
}): ReactNode {
  return createElement(
    "span",
    {
      "data-slot": "tabs-tab-icon",
      "aria-hidden": "true",
      ...(mirror ? { "data-mirror": "" } : {}),
      ...rest,
    },
    children,
  );
}

/** Props for `<TabsIndicator>`. */
export type TabsIndicatorProps = TabsPartProps & {
  /** Follows the tab under the pointer, and goes back to the selected one when the pointer leaves the list. */
  readonly followHover?: boolean | undefined;
};

/** Active tab indicator inside `<TabsList>`. */
export function TabsIndicator(props: TabsIndicatorProps): ReactNode {
  const { handle, setFollowHover } = useTabsScope("TabsIndicator");
  const { render, followHover = false, ...rest } = props;
  useIsomorphicLayoutEffect(() => {
    setFollowHover(followHover);
    return () => setFollowHover(false);
  }, [followHover, setFollowHover]);
  return usePart(handle, "indicator", rest, render);
}

// Decoration, kept out of an item's label: see `asDecoration`.
asItemIcon(TabsTabIcon);

// The compatibility names for this entry.
export * from "./compat/tabs";
