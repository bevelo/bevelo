// The Solid adapter for the tabs primitive.
//
// The primitive owns the selection (controlled and uncontrolled, the fallback to
// the first enabled tab, the report), the roving tab stop, the movement model
// (arrows, Home/End, wrap, disabled skipping, the reading direction), the
// activation direction and the ids. Solid owns every element, and the one thing
// a DOM-free kernel cannot do: after the primitive has moved the tab stop, this
// wrapper moves DOM focus to the tab whose value it names.
//
// Two surfaces, the same pair React offers:
//
// - `Tabs` without children is the whole component: one root with the tablist,
//   the tabs, the optional indicator and every panel inside it, built from
//   `items`.
// - `Tabs` with children is the composition root: it creates the instance and
//   publishes it, and renders nothing of its own. `TabsList` places the
//   tablist, `TabsTab` one tab each and `TabsPanel` one panel each.
//
// The composition root takes `items`, the same prop the whole component takes:
// Solid has no descriptor tree to inspect (its children are already created nodes
// when the root runs), so the parts cannot declare the item list for it. This is
// also the shape the other Solid collection surfaces (radio, accordion) use; a
// part still names its tab by `value` and renders its own children.
//
// @stable — follows semver.

import {
  createContext,
  createMemo,
  splitProps,
} from "solid-js";
import type { JSX } from "solid-js";
import { tabsPrimitive } from "@bevelo/core/primitives/tabs";
import type {
  ChangeDetails,
} from "@bevelo/core";
import type {
  PrimitiveTabsApi,
  PrimitiveTabsChangeReason,
  PrimitiveTabsItem,
  PrimitiveTabsOptions,
  PrimitiveTabsState,
} from "@bevelo/core/primitives/tabs";
import { renderDescriptionChildren } from "./description-content";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, PartOptions } from "./headless";
import { requireScope } from "./headless-props";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";

/** The imperative half of a `Tabs`: the primitive's api, reached through a controller. */
export type TabsApi = PrimitiveTabsApi;

/** A controller for a `Tabs`: its api (`select`, `selectedValue`, `setFocus`...) once mounted. */
export function createTabsController(): Controller<TabsApi> {
  return createController<TabsApi>();
}

export type TabsProps = {
  /** The host's selected value. A present value makes the tabs controlled. */
  value?: string | undefined;
  /** What is selected when the host does not control it. */
  defaultValue?: string;
  orientation?: "horizontal" | "vertical";
  activationMode?: "automatic" | "manual";
  /** Whether every panel stays mounted, with the inactive ones hidden. */
  mountAllPanels?: boolean;
  /** Disables the whole tablist. */
  disabled?: boolean;
  /** Passes cancellable change details as the second argument to `onChange`. */
  changeDetails?: boolean;
  /** Reports the next value; the host owns what follows. */
  onChange?: (value: string, details: ChangeDetails<PrimitiveTabsChangeReason>) => void;
  /** The tabs, in render order. */
  items?: readonly PrimitiveTabsItem[];
  /** Id prefix for the tab and panel ids; a generated one is used when absent. */
  id?: string;
  /** Accessible name of the tablist. */
  label?: string;
  /** Publishes the measured indicator inside the tablist. */
  indicator?: boolean;
  /** Receives the component's api while mounted. */
  controller?: Controller<TabsApi>;
  /** Replace the root element. It receives the part's props and state. */
  render?: HeadlessPartRender<Record<string, unknown>>;
  /** The root element. */
  ref?: unknown;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** The props a composed tabs takes: the whole component's props, plus parts. */
export interface ComposedTabsProps extends TabsProps {
  children?: JSX.Element;
}

/** The props one tabs part accepts. */
export type TabsPartProps = {
  children?: JSX.Element | ((state: Record<string, unknown>) => JSX.Element);
  render?: HeadlessPartRender<Record<string, unknown>>;
  /** Render the part as this tag instead of the primitive's. */
  tag?: string;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  ref?: unknown;
  [key: string]: unknown;
};

/** A tab or panel part names its tab by value. */
export interface TabsNamedPartProps extends TabsPartProps {
  /** The `items` value this part stands for. */
  readonly value?: string | undefined;
}

type TabsHandle = HeadlessHandle<
  PrimitiveTabsOptions,
  PrimitiveTabsState,
  PrimitiveTabsApi
>;

/** The empty item list, shared so an absent `items` prop is not a new array. */
const NO_ITEMS: readonly PrimitiveTabsItem[] = [];

const OPTION_KEYS = [
  "value",
  "defaultValue",
  "orientation",
  "activationMode",
  "mountAllPanels",
  "disabled",
  "changeDetails",
  "onChange",
  "items",
  "id",
  "label",
  "indicator",
  "render",
  "controller",
] as const;

/** The primitive options for a props object, read reactively when it is a proxy. */
function tabsOptions(
  props: TabsProps,
  items: readonly PrimitiveTabsItem[],
): Partial<PrimitiveTabsOptions> {
  return {
    ...(props.value === undefined ? {} : { value: props.value }),
    defaultValue: props.defaultValue ?? "",
    orientation: props.orientation ?? "horizontal",
    activationMode: props.activationMode ?? "automatic",
    mountAllPanels: props.mountAllPanels !== false,
    disabled: props.disabled === true,
    items,
    ...(props.id === undefined ? {} : { id: props.id }),
    label: props.label ?? "",
    indicator: props.indicator === true,
    ...(props.changeDetails === undefined ? {} : { changeDetails: props.changeDetails }),
    ...(props.onChange === undefined ? {} : { onChange: props.onChange }),
  };
}

/** The part options a part prop object supplies: a tag override and an address. */
function partOptions(
  props: { tag?: string },
  address?: { readonly index?: number },
): PartOptions {
  // Getters, so a row that reorders (its index changes under it) and a host that
  // swaps `tag` are read when the adapter asks, not when this ran.
  return {
    get tag() {
      return props.tag;
    },
    get index() {
      return address?.index;
    },
  };
}

/** One item's tab: the icon slot (when the item has one) and the label. */
function TabRow(props: {
  readonly handle: TabsHandle;
  readonly index: number;
  readonly item: PrimitiveTabsItem;
}): JSX.Element {
  const address = {
    get index(): number {
      return props.index;
    },
  };
  const icon = usePart(
    props.handle,
    "icon",
    () => ({
      children:
        props.item.icon === undefined ? undefined : renderDescriptionChildren(props.item.icon),
    }),
    undefined,
    address,
  );
  return usePart(
    props.handle,
    "tab",
    () => ({
      // A tab with no icon renders the empty icon slot and the words; the slot
      // itself is `when`-gated by the primitive.
      children: [icon, props.item.label],
    }),
    undefined,
    address,
  );
}

/** One item's panel: the description content, or an empty panel. */
function PanelRow(props: {
  readonly handle: TabsHandle;
  readonly index: number;
  readonly item: PrimitiveTabsItem;
}): JSX.Element {
  const address = {
    get index(): number {
      return props.index;
    },
  };
  return usePart(
    props.handle,
    "panel",
    () => ({
      children:
        props.item.content === undefined
          ? undefined
          : renderDescriptionChildren(props.item.content),
    }),
    undefined,
    address,
  );
}

/** The whole component: the tablist and the panels, built from `items`. */
function TabsWhole(props: TabsProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);
  const handle = usePrimitive(tabsPrimitive, () =>
    tabsOptions(local, local.items ?? NO_ITEMS),
  );
  useControllerAttach(local.controller, handle.api);

  // Built once: the elements follow the state themselves, and the two memos
  // rebuild only the rows when the item list changes.
  const tabs = createMemo(() =>
    (local.items ?? NO_ITEMS).map((item, index) => (
      <TabRow handle={handle} index={index} item={item} />
    )),
  );
  const panels = createMemo(() =>
    (local.items ?? NO_ITEMS).map((item, index) => (
      <PanelRow handle={handle} index={index} item={item} />
    )),
  );
  const indicator = usePart(handle, "indicator");
  const list = usePart(handle, "list", () => ({
    children: [tabs(), indicator],
  }));

  return usePart(
    handle,
    "root",
    () => ({ ...element, children: [list, panels()] }),
    local.render,
  );
}

/** What the parts below a composition root read. */
interface TabsScope {
  readonly handle: TabsHandle;
  /** Read through a getter so a host that swaps `items` reaches the parts. */
  readonly items: readonly PrimitiveTabsItem[];
}

const TabsContext = createContext<TabsScope | undefined>(undefined);

/**
 * The composition root: an instance with no element of its own.
 *
 * `render` is accepted for prop compatibility with the whole component but has
 * nothing to replace here — the host owns every element through the parts — so it
 * is dropped. `class`/`style`/`data-*` are the same case: no root element exists
 * to carry them; a host puts them on `TabsList` or the container it wrote.
 */
function TabsComposition(props: ComposedTabsProps): JSX.Element {
  const [local] = splitProps(props, [...OPTION_KEYS, "children"]);
  const items = createMemo(() => local.items ?? NO_ITEMS);
  // The indicator part is published whenever parts are composed: it renders
  // only where a TabsIndicator asks for it.
  const handle = usePrimitive(tabsPrimitive, () => ({ ...tabsOptions(local, items()), indicator: true }));
  useControllerAttach(local.controller, handle.api);
  // A getter, so a host that swaps the item list does not need to re-create the
  // root for the parts to see it.
  const scope: TabsScope = {
    handle,
    get items() {
      return items();
    },
  };
  return (
    <TabsContext.Provider value={scope}>{local.children}</TabsContext.Provider>
  );
}

/**
 * A tabs, whole or composed.
 *
 * Whether the host wrote children decides the surface. Reading whether the props
 * object *has* a children key does not run the JSX getter, so the children are
 * created for the first time inside the Provider where the parts can see their
 * context.
 */
export function Tabs(props: ComposedTabsProps): JSX.Element {
  if (!("children" in (props as Record<string, unknown>))) {
    return <TabsWhole {...(props as TabsProps)} />;
  }
  return <TabsComposition {...props} />;
}

/** The composition root, under the name the other Solid parts surfaces use. */
export function TabsRoot(props: ComposedTabsProps): JSX.Element {
  return <TabsComposition {...props} />;
}

/**
 * The handle and item list a part reads, or a message that says how to give it
 * one. A part outside its tabs is a wiring mistake, not a state to render
 * around.
 */
function useTabsScope(part: string): TabsScope {
  return requireScope(
    TabsContext,
    part,
    "Tabs",
    " (the composition root that creates the instance).",
  );
}

/**
 * The index of the item a part names.
 *
 * The parts are the elements the primitive describes per item — one tab and one
 * panel per item — so the item's position is what identifies the part. A value
 * that names no item is a wiring mistake with no honest fallback, and it says
 * which value it was.
 */
function itemIndexOf(
  part: string,
  items: readonly PrimitiveTabsItem[],
  value: string | undefined,
): number {
  if (value === undefined) {
    throw new Error(
      "<" + part + "> needs the value of the item it renders, e.g. <" + part + ' value="billing">.',
    );
  }
  const found = items.findIndex((item) => item.value === value);
  if (found === -1) {
    const known = items.map((item) => item.value).join(", ");
    throw new Error(
      "<" + part + ' value="' + value + '">: no item has that value. The items are: ' +
        (known || "none") +
        ".",
    );
  }
  return found;
}

/**
 * The row of tabs: a tablist with one tab stop and arrow keys between the tabs.
 *
 * It is the `list` part, so it carries role=tablist, the orientation and the
 * accessible name; the host's children are the tabs, in the order the selector
 * should read them.
 */
export function TabsList(props: TabsPartProps): JSX.Element {
  const [local, rest] = splitProps(props, ["render", "tag"]);
  const scope = useTabsScope("TabsList");
  return usePart(scope.handle, "list", () => rest, local.render, partOptions(local));
}

/**
 * A tab: the element a press and the arrow keys act on.
 *
 * `value` names the item, so the part is the primitive's own tab element — its
 * ARIA, its data attributes and its click/keydown listeners included — and the
 * host's children replace the item's label. The wrapper adds the focus move the
 * primitive cannot make, after the primitive's own key handler.
 */
export function TabsTab(props: TabsNamedPartProps): JSX.Element {
  const [local, rest] = splitProps(props, ["value", "render", "tag", "children"]);
  const scope = useTabsScope("TabsTab");
  const index = createMemo(() => itemIndexOf("TabsTab", scope.items, local.value));
  // A host that names its tabs in `items` and leaves the part empty still gets
  // the item's label; explicit children win.
  const label = (): unknown =>
    local.children === undefined ? scope.items[index()]?.label : local.children;
  const address = {
    get index(): number {
      return index();
    },
  };
  return usePart(
    scope.handle,
    "tab",
    () => ({ ...rest, children: label() }),
    local.render,
    partOptions(local, address),
  );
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
export function TabsPanel(props: TabsNamedPartProps): JSX.Element {
  const [local, rest] = splitProps(props, ["value", "render", "tag", "children"]);
  const scope = useTabsScope("TabsPanel");
  const index = createMemo(() => itemIndexOf("TabsPanel", scope.items, local.value));
  if (scope.handle.part("panel", { index: index() }) === undefined) {
    throw new Error(
      '<TabsPanel value="' +
        String(local.value) +
        '">: the panel is not mounted. mountAllPanels is false and its tab is not selected, ' +
        "so the primitive publishes no panel for it.",
    );
  }
  // The item's description content is the fallback when the part is empty; the
  // host's own children win.
  const content = (): unknown => {
    if (local.children !== undefined) {
      return local.children;
    }
    const item = scope.items[index()];
    return item?.content === undefined ? undefined : renderDescriptionChildren(item.content);
  };
  const address = {
    get index(): number {
      return index();
    },
  };
  return usePart(
    scope.handle,
    "panel",
    () => ({ ...rest, children: content() }),
    local.render,
    partOptions(local, address),
  );
}

/**
 * The measured active-tab indicator, placed inside `TabsList`. The composition
 * root publishes the part, so it renders wherever the host puts it.
 */
export function TabsIndicator(props: TabsPartProps): JSX.Element {
  const [local, rest] = splitProps(props, ["render", "tag"]);
  const scope = useTabsScope("TabsIndicator");
  return usePart(scope.handle, "indicator", () => rest, local.render, partOptions(local));
}
