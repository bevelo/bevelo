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
  PrimitiveTabsItem,
  PrimitiveTabsOptions,
  PrimitiveTabsState,
} from "@bevelo/core/primitives/tabs";
import type { TabItem } from "@bevelo/core";
import { descriptionNodes } from "./describe";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PartHostProps, PrimitiveState, RenderProp } from "./primitive";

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
// Two surfaces, the same pair the component had:
//
// - `Tabs` without parts among its children is the whole component: the tablist
//   and the panels are built from `items`.
// - `Tabs` with parts is only the composition root — an instance published to
//   the parts below, rendering no element of its own — so the host decides where
//   the tablist, the tabs and the panels are. The tabs the parts name are the
//   primitive's items, which is what lets `<TabsTab value="billing">` resolve the
//   element the primitive describes for it.
//
// What this wrapper gained when it moved to the primitive: the unknown props
// now land on the root (`data-*`/`aria-*`), `ref` chains instead of replacing,
// and the parts are host elements rather than projections of a detached
// instance.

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
  defaultValue?: string;
  orientation?: "horizontal" | "vertical";
  activationMode?: "automatic" | "manual";
  /** Convenience alias for `activationMode`. */
  activation?: "automatic" | "manual" | string;
  /** Whether arrow navigation wraps around the ends. */
  loop?: boolean;
  /** Allow browser find-in-page to reveal hidden panels. */
  hiddenUntilFound?: boolean;
  /** Whether every panel stays mounted, with the inactive ones hidden. */
  mountAllPanels?: boolean;
  /** Disables the whole tablist. */
  disabled?: boolean;
  /** Reports the next value; the host owns what follows. */
  onChange?: (value: string) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: (value: string, details: { readonly reason: string }) => void;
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
  ref?: Ref<HTMLElement> | { current: unknown } | null;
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

/** The props one tabs part accepts. */
export type TabsPartProps = PartHostProps<PrimitiveState>;

/** A tab or panel part names its tab by value. */
export interface TabsNamedPartProps extends TabsPartProps {
  /** The `items` value this part stands for. */
  readonly value?: string | undefined;
  readonly keepMounted?: boolean | undefined;
}

/** The primitive options for a props object. */
function tabsOptions(
  props: TabsProps,
  items: readonly PrimitiveTabsItem[],
): Partial<PrimitiveTabsOptions> {
  const { onValueChange } = props;
  const resolvedValue = props.value === null ? "" : props.value;
  const resolvedActivation =
    props.activation === "manual" || props.activation === "automatic"
      ? props.activation
      : props.activationMode ?? "automatic";
  const forwardedValueChange = onValueChange
    ? (next: string) => {
        if (onValueChange.length > 1) onValueChange(next, { reason: "press" });
        else (onValueChange as (v: string) => void)(next);
      }
    : undefined;
  return {
    ...(resolvedValue === undefined ? {} : { value: resolvedValue }),
    defaultValue: props.defaultValue ?? "",
    orientation: props.orientation ?? "horizontal",
    activationMode: resolvedActivation,
    mountAllPanels: props.mountAllPanels !== false,
    disabled: props.disabled === true,
    items,
    ...(props.id === undefined ? {} : { id: props.id }),
    label: props.label ?? "",
    indicator: props.indicator === true,
    ...(props.onChange === undefined ? {} : { onChange: props.onChange }),
    ...(forwardedValueChange === undefined ? {} : { onValueChange: forwardedValueChange }),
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
    handle as never,
    "icon",
    { children: item.icon === undefined ? undefined : descriptionNodes(item.icon) },
    undefined,
    { index },
  );
  return usePart(
    handle as never,
    "tab",
    {
      // A tab with no icon is the label alone; with one, the icon element sits
      // before the words, the reference's tab-icon slot.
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
    handle as never,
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
    activation: _activation,
    loop: _loop,
    hiddenUntilFound: _hiddenUntilFound,
    mountAllPanels: _mountAllPanels,
    disabled: _disabled,
    onChange: _onChange,
    onValueChange: _onValueChange,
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
  const indicator = usePart(handle as never, "indicator", {}) as ReactNode;
  const list = usePart(
    handle as never,
    "list",
    {
      children: createElement(Fragment, null, tabs, indicator),
    },
  );
  const panels = items.map((item, index) =>
    createElement(PanelRow, { key: "panel:" + item.value, handle, index, item }),
  );

  return usePart(
    handle as never,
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
}

const TabsScopeContext = createContext<TabsScope | null>(null);

/**
 * The tabs a composed tree names, as the primitive's item model.
 *
 * A part carries what it knows: the value it stands for and whether it is
 * disabled. The label is the part's children, which the part renders itself, so
 * the item's label stays empty — the tab element is given the host's content and
 * that content wins. Panels need no entry beyond their tab.
 */
function itemsFromParts(node: ReactNode): PrimitiveTabsItem[] {
  const items: PrimitiveTabsItem[] = [];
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
    // TabsTrigger is the same function, so one comparison covers both names.
    if (child.type === TabsTab) {
      const props = child.props as { value?: unknown; disabled?: unknown };
      if (typeof props.value === "string" && !items.some((item) => item.value === props.value)) {
        items.push({ value: props.value, label: "", disabled: props.disabled === true });
      }
      return;
    }
    // Tabs are the list's children; a fragment or HTML wrapper element is transparent. Nothing inside
    // a panel is descended into once inside TabsPanel, so nested tabs aren't mistaken for this one's.
    if (child.type === Fragment || child.type === TabsList || typeof child.type === "string") {
      visit((child.props as { children?: ReactNode }).children);
    }
  };
  visit(node);
  return items;
}

/** Whether a node tree holds one of this family's parts. */
function hasTabsParts(node: ReactNode): boolean {
  if (Array.isArray(node)) {
    return node.some((child) => hasTabsParts(child as ReactNode));
  }
  if (!isValidElement(node)) {
    return false;
  }
  if (node.type === Fragment || typeof node.type === "string") {
    return hasTabsParts((node.props as { children?: ReactNode }).children);
  }
  return TABS_PARTS.has(node.type);
}

/**
 * The parts this family owns, compared by identity: a node tree holds one of
 * these and the root composes, or the whole component renders as it always did.
 * TabsTrigger is an alias of TabsTab, so one entry covers both import names.
 */
const TABS_PARTS: ReadonlySet<unknown> = new Set<unknown>([TabsList, TabsTab, TabsPanel]);

function hasPart(node: ReactNode, target: unknown): boolean {
  if (Array.isArray(node)) {
    return node.some((child) => hasPart(child as ReactNode, target));
  }
  if (!isValidElement(node)) {
    return false;
  }
  if (node.type === Fragment) {
    return hasPart((node.props as { children?: ReactNode }).children, target);
  }
  if (node.type === target) {
    return true;
  }
  return hasPart((node.props as { children?: ReactNode }).children, target);
}

/** The composition root: an instance published to the parts, no element of its own. */
function TabsComposition(props: ComposedTabsProps): ReactElement {
  const { children, items: given } = props;
  const items = useMemo(
    () => (given !== undefined && given.length > 0 ? given : itemsFromParts(children)),
    [given, children],
  );
  const needsIndicator = useMemo(() => hasPart(children, TabsIndicator), [children]);
  const handle = usePrimitive(
    tabsPrimitive,
    tabsOptions(needsIndicator ? { ...props, indicator: true } : props, items),
  );
  useControllerAttach(props.controller, handle.api);
  return createElement(
    TabsScopeContext.Provider,
    { value: { handle, items } },
    children,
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
    const known = items.map((item) => item.value).join(", ");
    throw new Error(
      "<" + part + ' value="' + value + '">: no item has that value. The items are: ' + (known || "none") + ".",
    );
  }
  return index;
}

/**
 * Tabs, composed out of the parts the host places.
 *
 * Without parts among the children this is the whole component, unchanged: the
 * tablist and the panels are built from `items`. With parts it is only the
 * composition root — an instance, published to the parts below, that renders no
 * element of its own — so the host decides where the tablist, the tabs and the
 * panels are. The tabs the parts name are the primitive's items, which is what
 * lets `<TabsTab value="billing">` resolve the element the primitive describes
 * for it.
 */
export function Tabs(props: ComposedTabsProps): ReactElement {
  if (!hasTabsParts(props.children) && !(props.children !== undefined && props.items !== undefined)) {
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
  return usePart(handle as never, "list", rest, render);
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
  const { handle, items } = useTabsScope("TabsTab");
  const index = itemIndex("TabsTab", items, value);
  const { render, ...rest } = props;
  // A host that names its tabs in `items` and leaves the part empty still gets
  // the item's label, which is what the old projection rendered; explicit
  // children win.
  const label = children === undefined ? items[index]?.label : children;
  return usePart(handle as never, "tab", { ...rest, children: label }, render, {
    index,
  });
}

/**
 * A tab, under the name the component's prose uses.
 *
 * The reference calls the part `TabsTab`; `TabsTrigger` is the same component,
 * for a host that reads the tablist as a trigger. One element, two import names.
 */
export const TabsTrigger = TabsTab;

/**
 * The panel of the tab with the same `value`, shown while that tab is selected.
 *
 * The host's children are the content. Every panel is mounted by default (the
 * tabs pattern needs each tab's aria-controls to resolve), which is also what
 * lets a part name a panel the primitive is not currently showing; a tablist with
 * `mountAllPanels={false}` only has the selected panel to give a part, so a
 * composed panel for another tab is refused with a message that says so.
 */
export function TabsPanel({ value, children, ...props }: TabsNamedPartProps): ReactNode {
  const { handle, items } = useTabsScope("TabsPanel");
  const index = itemIndex("TabsPanel", items, value);
  if (handle.part("panel", { index }) === undefined) {
    throw new Error(
      "<TabsPanel" +
        ' value="' +
        String(value) +
        '">: the panel is not mounted. mountAllPanels is false and its tab is not selected, ' +
        "so the primitive publishes no panel for it.",
    );
  }
  const { render, keepMounted: _keepMounted, ...rest } = props;
  // The item's description content is the fallback when the part is empty; the
  // host's own children win.
  const item = items[index];
  const content =
    children === undefined
      ? item?.content === undefined
        ? undefined
        : descriptionNodes(item.content)
      : children;
  return usePart(handle as never, "panel", { ...rest, children: content }, render, { index });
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

/** Active tab indicator inside `<TabsList>`. */
export function TabsIndicator(props: TabsPartProps): ReactNode {
  const { handle } = useTabsScope("TabsIndicator");
  const { render, ...rest } = props;
  return usePart(handle as never, "indicator", rest, render);
}
