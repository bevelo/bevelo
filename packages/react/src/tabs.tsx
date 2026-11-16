/**
 * @stable
 */
import { Fragment, createContext, createElement, isValidElement, useContext } from "react";
import type { ReactElement, ReactNode } from "react";
import { tabs } from "@ui-kit/core";
import type { TabItem } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";
import { presentIn, readIn, usePart, usePrimitive } from "./primitive";
import type { PartHostProps, PrimitiveHandle, PrimitiveState } from "./primitive";

const WholeTabs = createReactComponent(tabs);

/** Props for `Tabs`. */
export type TabsProps = PropsOfComponent<typeof WholeTabs>;

/**
 * The props a composed tabs takes: the whole component's props, plus the parts
 * the host places itself.
 *
 * `items` is optional here, unlike the whole component: the parts name their
 * tabs, so the list of items is read off the parts when the host passes none.
 * An explicit `items` still wins, for a tablist whose panel content is a
 * description tree or whose labels the core renders.
 */
export interface ComposedTabsProps extends TabsProps {
  children?: ReactNode;
}

/** The context name a tab part reads its handle from. */
const TABS = "tabs";

/**
 * The tabs a composed tree names, as the component's item model.
 *
 * A part carries what it knows: the value it stands for and whether it is
 * disabled. The label is the part's children, which the part renders itself, so
 * the item's label stays empty - the kit's own tab element is given the host's
 * content and that content wins. Panels need no entry beyond their tab: the
 * panel part renders the host's content too.
 */
function itemsFromParts(node: ReactNode): TabItem[] {
  const items: TabItem[] = [];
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
    // Tabs are the list's children; a fragment is transparent. Nothing else is
    // descended into, so a nested tabs inside a panel is not mistaken for this
    // one's tabs.
    if (child.type === Fragment || child.type === TabsList) {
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
  if (node.type === Fragment) {
    return hasTabsParts((node.props as { children?: ReactNode }).children);
  }
  return TABS_PARTS.has(node.type);
}

/**
 * The parts this family owns, compared by identity: a node tree holds one of
 * these and the root composes, or the whole component renders as it always did.
 * TabsTrigger is an alias of TabsTab, so one entry covers both import names.
 */
const TABS_PARTS: ReadonlySet<unknown> = new Set<unknown>([
  TabsList,
  TabsTab,
  TabsPanel,
]);

/**
 * What a tab part needs besides the handle: the item list, so a part that names
 * a value can be matched to the element the kit rendered for it.
 */
interface TabsScope {
  readonly items: readonly TabItem[];
}

const TabsScopeContext = createContext<TabsScope | null>(null);

/** The props one tabs part accepts. */
export type TabsPartProps = PartHostProps<PrimitiveState>;

/** A tab or panel part names its tab by value. */
export interface TabsNamedPartProps extends TabsPartProps {
  /** The `items` value this part stands for. */
  readonly value?: string | undefined;
}

/**
 * Tabs, composed out of the parts the host places.
 *
 * Without children this is the generated whole component, unchanged: the tablist
 * and the panels are built from `items`. With children it is only the
 * composition root - an instance, published to the parts below, that renders no
 * element of its own - so the host decides where the tablist, the tabs and the
 * panels are. The tabs the parts name are the component's items, which is what
 * lets `<TabsTab value="billing">` resolve the element the kit built for it.
 */
export function Tabs(props: ComposedTabsProps): ReactElement {
  if (!hasTabsParts(props.children)) {
    // No part among the children: the generated whole component, unchanged. A
    // children value that is not a part does not switch the component either.
    return createElement(WholeTabs, props as TabsProps);
  }
  return createElement(TabsComposition, props);
}

Tabs.displayName = "Tabs";

function TabsComposition(props: ComposedTabsProps): ReactElement {
  const { children, render: _render, ...options } = props;
  // The items are the component's model, not necessarily the host's prop: the
  // reference writes only parts, so the tabs the parts name are the items. An
  // explicit `items` prop still wins (it can carry panel content and a label the
  // core renders itself), and the parts then refer to it by value.
  const items =
    options.items !== undefined && options.items.length > 0
      ? options.items
      : itemsFromParts(children);
  const handle = usePrimitive(tabs, { ...options, items } as never);
  const Provider = presentIn(handle, TABS);
  return createElement(
    Provider,
    null,
    createElement(TabsScopeContext.Provider, { value: { items } }, children),
  );
}

function useTabsHandle(part: string): PrimitiveHandle {
  const handle = readIn<PrimitiveHandle>(TABS, { optional: true, part });
  if (handle === null) {
    throw new Error(
      "<" +
        part +
        "> must be rendered inside <Tabs> (the composition root that creates the instance).",
    );
  }
  return handle;
}

/**
 * The index of the item a part names.
 *
 * The parts are the same elements `items` produced - the kit builds one tab and
 * one panel per item - so the item's position is what identifies the part. A
 * value that names no item is a wiring mistake with no honest fallback, and it
 * says which value it was.
 */
function useItemIndex(part: string, value: string | undefined): number {
  const scope = useContext(TabsScopeContext);
  if (value === undefined) {
    throw new Error(
      "<" + part + "> needs the value of the item it renders, e.g. <" + part + ' value="billing">.',
    );
  }
  const index = scope?.items.findIndex((item) => item.value === value) ?? -1;
  if (index === -1) {
    const known = (scope?.items ?? []).map((item) => item.value).join(", ");
    throw new Error(
      "<" + part + ' value="' + value + '">: no item has that value. The items are: ' + (known || "none") + ".",
    );
  }
  return index;
}

/**
 * The row of tabs: a tablist with one tab stop and arrow keys between the tabs.
 *
 * It is the `list` part, so it carries role=tablist, the orientation and the
 * accessible name; the host's children are the tabs, in the order the selector
 * should read them.
 */
export function TabsList(props: TabsPartProps): ReactNode {
  return usePart("list", useTabsHandle("TabsList"), props);
}

/**
 * A tab: the element a press and the arrow keys act on.
 *
 * `value` names the item, so the part is the kit's own tab element - its ARIA,
 * its data-state and its click/keydown listeners included - and the host's
 * children replace the item's label.
 */
export function TabsTab({ value, ...props }: TabsNamedPartProps): ReactNode {
  const index = useItemIndex("TabsTab", value);
  return usePart("tab", useTabsHandle("TabsTab"), props, undefined, { index });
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
 * lets a part name a panel the kit is not currently showing; a tablist with
 * `mountAllPanels={false}` only has the selected panel to give a part, so a
 * composed panel for another tab is refused with a message that says so.
 */
export function TabsPanel({ value, ...props }: TabsNamedPartProps): ReactNode {
  const index = useItemIndex("TabsPanel", value);
  return usePart("panel", useTabsHandle("TabsPanel"), props, undefined, { index });
}
