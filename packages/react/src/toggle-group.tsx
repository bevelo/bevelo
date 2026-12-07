/**
 * @stable
 */
import { createElement, Fragment, isValidElement, useMemo } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type { ChangeDetails, ToggleGroupChangeReason, ToggleGroupItem } from "@bevelo/core";
import { toggleGroupPrimitive } from "@bevelo/core/primitives/toggle-group";
import type {
  PrimitiveToggleGroupApi,
  PrimitiveToggleGroupOptions,
  PrimitiveToggleGroupState,
} from "@bevelo/core/primitives/toggle-group";
import { hasItemIcon, toggleGroupEntry, ToggleGroupScopeContext } from "./compound-helpers";
import { createController, useControllerAttach, type Controller } from "./controller";
import { useCollection } from "./compound-registry";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { useToolbarMembership } from "./toolbar-context";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

// The headless path for a toggle group.
//
// The primitive owns the pressed set (controlled and uncontrolled, the single-mode
// rule, the report), the tab stop and the movement model (arrows move focus without
// changing a value, Home/End, wrapping). This wrapper owns every element:
// the group, its buttons and their icons. It moves DOM focus after the primitive has
// moved the tab stop.
//
// The primitive reads the horizontal arrows left to right. The component this
// replaces swapped them under dir=rtl, so the wrapper keeps that swap: it handles the
// key in the capture phase, before the button's own handler runs.

/** The imperative api a ToggleGroup controller reads and writes. */
export interface ToggleGroupApi {
  /** The pressed values, in the order the toggles appear. */
  readonly value: readonly string[];
  /** Replaces the pressed values. `onChange` hears it with reason "controller". */
  setValue(values: readonly string[]): void;
}

/** Creates an imperative controller for a `ToggleGroup` instance. */
export function createToggleGroupController(): Controller<ToggleGroupApi> {
  return createController<ToggleGroupApi>();
}

/** Props for `ToggleGroup`. */
export type ToggleGroupProps = {
  /** The host's pressed values. A present value makes the group controlled. */
  value?: readonly string[] | undefined;
  /** What is pressed when the host does not control it. */
  defaultValue?: readonly string[] | undefined;
  /** Whether one value or a set may be pressed. */
  type?: "single" | "multiple" | undefined;
  /** Axis of the group, which decides which arrow keys move. */
  orientation?: "horizontal" | "vertical" | undefined;
  /** Disables every button at once. */
  disabled?: boolean | undefined;
  /** Whether pressing the pressed button of a `single` group unpresses it. Defaults to true. */
  deselectable?: boolean | undefined;
  /** Whether the arrows wrap from one end to the other. Defaults to true. */
  loop?: boolean | undefined;
  /** Accessible name of the group. */
  label?: string | undefined;
  /** The group's own id. Nothing is generated when it is absent. */
  id?: string | undefined;
  /** The buttons, in render order. */
  items?: readonly ToggleGroupItem[] | undefined;
  /** Compound `<Toggle value="...">` children. */
  children?: ReactNode;
  /** Imperative controller handle: reads the pressed values and sets them. */
  controller?: Controller<ToggleGroupApi> | undefined;
  /** Reports the next pressed list; `details.cancel()` keeps the current one. */
  onChange?:
    | ((values: string[], details: ChangeDetails<ToggleGroupChangeReason>) => void)
    | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the group element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The group element. */
  ref?: Ref<HTMLElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type ToggleHandle = HeadlessHandle<
  PrimitiveToggleGroupOptions,
  PrimitiveToggleGroupState,
  PrimitiveToggleGroupApi
>;

const NO_ITEMS: readonly ToggleGroupItem[] = [];
const NO_VALUES: readonly string[] = [];

/** One button and its optional icon, as the primitive describes them for this index. */
function ToggleRow(props: {
  readonly handle: ToggleHandle;
  readonly index: number;
  readonly item: ToggleGroupItem;
}): ReactNode {
  const { handle, index, item } = props;
  // Every part is called unconditionally: the icon is `when`-gated in the primitive,
  // and an icon appearing later must not change the hook order.
  const icon = usePart(
    handle as never,
    "icon",
    item.icon === undefined || item.icon.length === 0 ? {} : { children: descriptionNodes(item.icon) },
    undefined,
    { index },
  );
  return usePart(
    handle as never,
    "toggle",
    { children: createElement(Fragment, null, icon, item.label) },
    undefined,
    { index },
  );
}

function extractToggleItems(
  node: ReactNode,
  out: ToggleGroupItem[] = [],
): ToggleGroupItem[] {
  if (Array.isArray(node)) {
    for (const child of node) extractToggleItems(child as ReactNode, out);
    return out;
  }
  if (!isValidElement(node)) return out;
  const el = node as ReactElement<Record<string, unknown>>;
  if (el.type === Fragment) {
    extractToggleItems(el.props["children"] as ReactNode, out);
    return out;
  }
  const tag = (el.type as { displayName?: string } | string | undefined);
  if (typeof el.props["value"] === "string" && (typeof tag !== "string" && tag?.displayName === "toggle")) {
    out.push(toggleGroupEntry(el.props, el.props["value"]));
    return out;
  }
  if (el.props["children"] !== undefined) {
    extractToggleItems(el.props["children"] as ReactNode, out);
  }
  return out;
}

export function ToggleGroup(props: ToggleGroupProps): ReactElement {
  const {
    value,
    defaultValue,
    type = "single",
    orientation = "horizontal",
    disabled = false,
    deselectable,
    loop,
    label = "",
    id,
    items: itemsProp,
    children,
    onChange,
    controller,
    className,
    style,
    render,
    ref,
    ...element
  } = props;

  const isCompound = itemsProp === undefined && children !== undefined;
  const walkedItems = useMemo(
    () => (isCompound ? extractToggleItems(children) : NO_ITEMS),
    [isCompound, children],
  );
  const collection = useCollection(walkedItems);
  const resolvedItems = itemsProp ?? collection.items;
  const indexByValue = useMemo(() => {
    const map = new Map<string, number>();
    resolvedItems.forEach((item, index) => map.set(item.value, index));
    return map;
  }, [resolvedItems]);

  // A toggle group inside a toolbar hands its single tab stop to the toolbar,
  // which roves across every control in the row: the group is no second stop
  // inside it, and a disabled group around it switches its buttons off.
  const toolbar = useToolbarMembership();

  const handle = usePrimitive(toggleGroupPrimitive, {
    ...(value === undefined ? {} : { value }),
    defaultValue: defaultValue ?? NO_VALUES,
    type,
    orientation: toolbar?.orientation ?? orientation,
    disabled: disabled || (toolbar?.disabled ?? false),
    tabStop: toolbar === null ? "own" : "inherited",
    ...(deselectable === undefined ? {} : { deselectable }),
    ...(loop === undefined ? {} : { loop }),
    items: resolvedItems,
    label,
    ...(id === undefined ? {} : { id }),
    ...(onChange === undefined ? {} : { onChange }),
  });

  const api = useMemo<ToggleGroupApi>(
    () => ({
      get value() {
        return handle.api.values();
      },
      setValue: (values) => handle.api.setValue(values),
    }),
    [handle.api],
  );
  useControllerAttach(controller, api);

  if (isCompound) {
    return createElement(
      ToggleGroupScopeContext.Provider,
      { value: { handle: handle as never, indexByValue, register: collection.register } },
      usePart(
        handle as never,
        "root",
        {
          ...(hasItemIcon(children) ? { "data-has-icons": "" } : {}),
          ...element,
          className,
          style,
          ref,
          children,
        },
        render as never,
      ) as ReactElement,
    );
  }

  return usePart(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: resolvedItems.map((item, index) =>
        createElement(ToggleRow, { key: item.value, handle, index, item }),
      ),
    },
    render as never,
  ) as ReactElement;
}

ToggleGroup.displayName = "toggle-group";

