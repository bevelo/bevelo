/**
 * @stable
 */
import { createContext, createElement, Fragment, isValidElement, useContext, useMemo, useState } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactNode, Ref } from "react";
import type { Child, Description } from "@bevelo/core";
import type { Scheduler } from "@bevelo/motion";
import { waterfallPrimitive } from "@bevelo/core/primitives/waterfall";
import type { WaterfallItem as WaterfallItemModel, WaterfallPlacement } from "@bevelo/core/primitives/waterfall";
import type { PrimitiveWaterfallApi } from "@bevelo/core/primitives/waterfall";
import { descriptionNode } from "./describe";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

export interface WaterfallDataItem {
  readonly value: string;
  readonly id?: string | undefined;
  readonly label?: string | undefined;
  readonly start?: number | undefined;
  readonly duration?: number | undefined;
  readonly height?: number | undefined;
  readonly children?: readonly WaterfallDataItem[] | undefined;
  readonly [key: string]: unknown;
}

export type WaterfallData = readonly WaterfallDataItem[];

export type WaterfallProps = {
  /** The items to place (masonry items or trace span hierarchy). */
  items?: readonly (WaterfallItemModel | WaterfallDataItem)[];
  /** How many equal columns to use in masonry layout. */
  columns?: number;
  /** Vertical gap between stacked items, in pixels. */
  gap?: number;
  /** Height of the scroll container, in pixels. 0 (the default) grows with the content. */
  height?: number;
  /** Visible time window `[start, end]` in trace mode. */
  range?: readonly [number, number] | undefined;
  /** Expanded row values when uncontrolled. */
  expanded?: readonly string[] | undefined;
  defaultExpanded?: readonly string[] | undefined;
  onExpandedChange?: ((expanded: string[]) => void) | undefined;
  /** Active/selected span value. */
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: ((value: string) => void) | undefined;
  /** Number formatting options for duration labels. */
  format?: Intl.NumberFormatOptions | { readonly [key: string]: unknown };
  /** Custom accessible label builder for a trace bar. */
  getBarLabel?: (
    item: WaterfallDataItem,
    metrics: { readonly start: number; readonly duration: number },
  ) => string;
  /** Called when a bar/row highlight changes. */
  onHighlight?: (value: string | undefined, details: { readonly index: number }) => void;
  /** The container's accessible name. */
  label?: string;
  /** Reports the visible id set whenever it changes on scroll. */
  onVisibleChange?: (ids: string[]) => void;
  /** Frame injection for scroll coalescing. */
  scheduler?: Scheduler;
  /** Item content or compound trace rows. */
  children?: ReactNode | readonly Child[];
  className?: string;
  style?: CSSProperties;
  /** Replace the container's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>;
  /** The container's element. */
  ref?: Ref<HTMLElement>;
  /** Receives the component's api (`placements`, `visibleIds`, `sync`, `expandAll`, `collapseAll`) while mounted. */
  controller?: Controller<WaterfallApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const NO_ITEMS: readonly WaterfallItemModel[] = Object.freeze([]);

type WaterfallHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

/** One item's content: children[position], description-converted when it is one. */
function childAt(
  children: ReactNode | readonly Child[] | undefined,
  position: number,
): ReactNode {
  const list: readonly unknown[] = Array.isArray(children)
    ? (children as readonly unknown[])
    : children === undefined || children === null
      ? []
      : [children];
  const child = list[position];
  if (child === null || child === undefined || child === false) {
    return undefined;
  }
  if (typeof child === "string" || typeof child === "number") {
    return child;
  }
  if (typeof child === "object" && child !== null && "tag" in (child as Record<string, unknown>)) {
    return descriptionNode(child as Description, position);
  }
  return child as ReactNode;
}

/** One placed item; a component so the address reaches usePart as a stable value. */
function WaterfallItemNode(props: {
  readonly handle: WaterfallHandle;
  readonly position: number;
  readonly placement: WaterfallPlacement;
  readonly children: ReactNode;
}): ReactNode {
  return usePart(
    props.handle,
    "item",
    { key: props.placement.id, children: props.children },
    undefined,
    { index: props.position },
  );
}

interface WaterfallTraceContextValue {
  readonly range: readonly [number, number];
  readonly spansByValue: ReadonlyMap<string, WaterfallDataItem>;
  readonly expanded: ReadonlySet<string>;
  readonly toggleExpand: (val: string) => void;
  readonly activeValue: string | undefined;
  readonly setActiveValue: (val: string) => void;
}
const WaterfallTraceContext = createContext<WaterfallTraceContextValue | null>(null);
const WaterfallRowContext = createContext<{ readonly value: string; readonly item?: WaterfallDataItem | undefined } | null>(null);

function isTraceCompound(children: ReactNode | readonly Child[] | undefined, items: readonly (WaterfallItemModel | WaterfallDataItem)[] | undefined): boolean {
  if (Array.isArray(items) && items.some((x) => "start" in x || "duration" in x || "value" in x)) return true;
  if (Array.isArray(children)) return children.some((c) => isValidElement(c) && (c.type === WaterfallHeaderRow || c.type === WaterfallRow || c.type === WaterfallAxis));
  return isValidElement(children) && (children.type === WaterfallHeaderRow || children.type === WaterfallRow || children.type === WaterfallAxis);
}

export function Waterfall(props: WaterfallProps): ReactNode {
  if (isTraceCompound(props.children, props.items)) {
    return createElement(WaterfallTraceRoot, props);
  }
  return createElement(WaterfallMasonryRoot, props);
}

function WaterfallTraceRoot(props: WaterfallProps): ReactNode {
  const {
    items = [],
    range: rangeProp,
    expanded: controlledExpanded,
    defaultExpanded = [],
    onExpandedChange,
    value: controlledValue,
    defaultValue,
    onValueChange,
    children,
    className,
    style,
    ref,
    ...rest
  } = props;

  const [uncontrolledExpanded, setUncontrolledExpanded] = useState<readonly string[]>(defaultExpanded);
  const [uncontrolledValue, setUncontrolledValue] = useState<string | null | undefined>(defaultValue);
  const expandedList = controlledExpanded ?? uncontrolledExpanded;
  const rawActiveValue = controlledValue === undefined ? uncontrolledValue : controlledValue;
  const activeValue = rawActiveValue ?? undefined;

  const spansByValue = useMemo(() => {
    const map = new Map<string, WaterfallDataItem>();
    const walk = (list: readonly WaterfallDataItem[]) => {
      for (const item of list) {
        const key = item.value ?? item.id ?? "";
        if (key) map.set(key, item);
        if (item.children) walk(item.children);
      }
    };
    walk(items as readonly WaterfallDataItem[]);
    return map;
  }, [items]);

  const range = useMemo<readonly [number, number]>(() => {
    if (rangeProp) return rangeProp;
    let maxEnd = 100;
    for (const s of spansByValue.values()) {
      const end = (s.start ?? 0) + (s.duration ?? 0);
      if (end > maxEnd) maxEnd = end;
    }
    return [0, maxEnd];
  }, [rangeProp, spansByValue]);

  const toggleExpand = (val: string) => {
    const next = expandedList.includes(val)
      ? expandedList.filter((x) => x !== val)
      : [...expandedList, val];
    if (controlledExpanded === undefined) setUncontrolledExpanded(next);
    onExpandedChange?.(next);
  };

  const setActiveValue = (val: string) => {
    if (controlledValue === undefined) setUncontrolledValue(val);
    onValueChange?.(val);
  };

  const {
    columns: _c,
    gap: _g,
    height: _h,
    label,
    onVisibleChange: _ov,
    scheduler: _s,
    render: _r,
    format: _fmt,
    getBarLabel: _gbl,
    onHighlight: _oh,
    controller,
    ...domProps
  } = rest;

  const traceApi = useMemo<WaterfallApi>(() => {
    const collectBranches = (list: readonly WaterfallDataItem[], out: string[] = []): string[] => {
      for (const item of list) {
        if (item.children && item.children.length > 0) {
          out.push(item.value ?? item.id ?? "");
          collectBranches(item.children, out);
        }
      }
      return out.filter(Boolean);
    };
    return {
      attach: () => {},
      visibleIds: () => [],
      placements: () => [],
      sync: () => {},
      onScroll: () => {},
      expandAll: () => {
        const all = collectBranches(items as readonly WaterfallDataItem[]);
        if (controlledExpanded === undefined) setUncontrolledExpanded(all);
        onExpandedChange?.(all);
      },
      collapseAll: () => {
        if (controlledExpanded === undefined) setUncontrolledExpanded([]);
        onExpandedChange?.([]);
      },
    };
  }, [items, controlledExpanded, onExpandedChange]);
  useControllerAttach(controller, traceApi);

  return createElement(
    WaterfallTraceContext.Provider,
    {
      value: {
        range,
        spansByValue,
        expanded: new Set(expandedList),
        toggleExpand,
        activeValue,
        setActiveValue,
      },
    },
    createElement(
      "div",
      {
        role: "treegrid",
        "data-slot": "waterfall",
        ...(label ? { "aria-label": label } : {}),
        className,
        style,
        ref,
        ...domProps,
      },
      children as ReactNode,
    ),
  );
}

function WaterfallMasonryRoot(props: WaterfallProps): ReactNode {
  const {
    items: _items,
    columns: _columns,
    gap: _gap,
    height: _height,
    range: _range,
    expanded: _expanded,
    defaultExpanded: _defaultExpanded,
    onExpandedChange: _onExpandedChange,
    value: _value,
    defaultValue: _defaultValue,
    onValueChange: _onValueChange,
    format: _format,
    getBarLabel: _getBarLabel,
    onHighlight: _onHighlight,
    label: _label,
    onVisibleChange: _onVisibleChange,
    scheduler: _scheduler,
    children,
    render,
    ref: hostRef,
    controller,
    ...element
  } = props;

  const handle = usePrimitive(waterfallPrimitive, {
    items: (props.items ?? NO_ITEMS) as readonly WaterfallItemModel[],
    columns: props.columns ?? 2,
    gap: props.gap ?? 8,
    height: props.height ?? 0,
    label: props.label ?? "",
    ...(props.onVisibleChange === undefined ? {} : { onVisibleChange: props.onVisibleChange }),
    ...(props.scheduler === undefined ? {} : { scheduler: props.scheduler }),
  });
  const api = handle.api;
  const fullApi = useMemo<WaterfallApi>(
    () => ({
      ...api,
      expandAll: () => {},
      collapseAll: () => {},
    }),
    [api],
  );
  useControllerAttach(controller, fullApi);

  const placements = api.placements();
  const nodes: ReactNode[] = [];
  for (let position = 0; position < placements.length; position += 1) {
    const placement = placements[position];
    if (placement === undefined) {
      continue;
    }
    nodes.push(
      createElement(WaterfallItemNode, {
        key: placement.id,
        handle: handle as WaterfallHandle,
        position,
        placement,
        children: childAt(children, position),
      }),
    );
  }

  const spacer = usePart(handle, "spacer");

  return usePart(
    handle,
    "root",
    {
      ...element,
      ref: hostRef,
      children: createElement(Fragment, null, ...nodes, spacer),
    },
    render as never,
  ) as ReactNode;
}

Waterfall.displayName = "waterfall";

export type WaterfallApi = PrimitiveWaterfallApi & {
  expandAll(): void;
  collapseAll(): void;
};

/** A controller for a `Waterfall`: its api, once the container is mounted. */
export function createWaterfallController(): Controller<WaterfallApi> {
  return createController<WaterfallApi>();
}

export interface WaterfallTickData {
  readonly time: number;
  readonly label: string;
}

/** Returns visible waterfall items (expanded trace hierarchy or viewport slice). */
export function visibleWaterfallRows(
  rows: WaterfallData,
  expanded: readonly string[] | ReadonlySet<string>,
): readonly { readonly item: WaterfallDataItem; readonly depth: number; readonly index: number }[];
export function visibleWaterfallRows<T>(rows: readonly T[], start?: number, count?: number): readonly T[];
export function visibleWaterfallRows<T>(
  rows: readonly T[] | WaterfallData,
  startOrExpanded: number | readonly string[] | ReadonlySet<string> = 0,
  count?: number,
):
  | readonly T[]
  | readonly { readonly item: WaterfallDataItem; readonly depth: number; readonly index: number }[] {
  if (Array.isArray(startOrExpanded) || startOrExpanded instanceof Set) {
    const exp = startOrExpanded instanceof Set ? startOrExpanded : new Set(startOrExpanded);
    const out: { readonly item: WaterfallDataItem; readonly depth: number; readonly index: number }[] = [];
    const walk = (list: WaterfallData, depth: number): void => {
      for (const item of list) {
        out.push({ item, depth, index: out.length });
        const key = item.value ?? item.id ?? "";
        if (item.children && item.children.length > 0 && exp.has(key)) {
          walk(item.children, depth + 1);
        }
      }
    };
    walk(rows as WaterfallData, 0);
    return out;
  }
  const start = typeof startOrExpanded === "number" ? startOrExpanded : 0;
  const sliceCount = count ?? rows.length;
  return (rows as readonly T[]).slice(Math.max(0, start), Math.max(0, start) + Math.max(0, sliceCount));
}

export function WaterfallHeaderRow(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { role: "row", "data-slot": "waterfall-header-row", ...props });
}
export function WaterfallColumnHeader(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { role: "columnheader", "data-slot": "waterfall-column-header", ...props });
}
export function WaterfallRow({
  value = "",
  children,
  onClick,
  ...rest
}: ComponentPropsWithoutRef<"div"> & { readonly value?: string | undefined }): ReactNode {
  const ctx = useContext(WaterfallTraceContext);
  const item = ctx?.spansByValue.get(value);
  const selected = Boolean(value && ctx?.activeValue === value);
  return createElement(
    WaterfallRowContext.Provider,
    { value: { value, item } },
    createElement(
      "div",
      {
        role: "row",
        "data-slot": "waterfall-row",
        "data-value": value,
        "aria-selected": selected ? "true" : undefined,
        "data-selected": selected ? "" : undefined,
        onClick: (e: React.MouseEvent<HTMLDivElement>) => {
          if (value) ctx?.setActiveValue(value);
          onClick?.(e);
        },
        ...rest,
      },
      children,
    ),
  );
}
export function WaterfallRowHeader(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { role: "rowheader", "data-slot": "waterfall-row-header", ...props });
}
export function WaterfallCell(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { role: "cell", "data-slot": "waterfall-cell", ...props });
}
export function WaterfallAxis({
  maxTicks,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly maxTicks?: number | undefined;
  readonly children?: ReactNode | ((state: { readonly ticks: readonly WaterfallTickData[] }) => ReactNode);
}): ReactNode {
  const ctx = useContext(WaterfallTraceContext);
  const [minT, maxT] = ctx?.range ?? [0, 100];
  const span = Math.max(1, maxT - minT);
  const count = Math.max(1, maxTicks && maxTicks > 1 ? maxTicks - 1 : 4);
  const ticks: WaterfallTickData[] = Array.from({ length: count + 1 }, (_, i) => {
    const time = Math.round(minT + (span * i) / count);
    return { time, label: `${time} ms` };
  });
  return createElement(
    "div",
    { "data-slot": "waterfall-axis", ...rest },
    typeof children === "function" ? children({ ticks }) : children,
  );
}
export function WaterfallTick({
  time,
  children,
  style,
  ...rest
}: ComponentPropsWithoutRef<"span"> & { readonly time: number }): ReactNode {
  const ctx = useContext(WaterfallTraceContext);
  const [minT, maxT] = ctx?.range ?? [0, 100];
  const pct = ((time - minT) / Math.max(1, maxT - minT)) * 100;
  return createElement(
    "span",
    {
      "data-slot": "waterfall-tick",
      style: { "--waterfall-tick": `${pct}%`, left: `${pct}%`, ...style } as CSSProperties,
      ...rest,
    },
    children,
  );
}
export function WaterfallBar({ style, ...rest }: ComponentPropsWithoutRef<"div">): ReactNode {
  const trace = useContext(WaterfallTraceContext);
  const row = useContext(WaterfallRowContext);
  const [minT, maxT] = trace?.range ?? [0, 100];
  const span = Math.max(1, maxT - minT);
  const start = row?.item?.start ?? 0;
  const dur = row?.item?.duration ?? 0;
  const startPct = ((start - minT) / span) * 100;
  const sizePct = Math.max(0, (dur / span) * 100);
  return createElement("div", {
    "data-slot": "waterfall-bar",
    style: {
      "--waterfall-start": `${startPct}%`,
      "--waterfall-size": `${sizePct}%`,
      ...style,
    } as CSSProperties,
    ...rest,
  });
}
export function WaterfallIndicator({
  children,
  onClick,
  ...rest
}: ComponentPropsWithoutRef<"button">): ReactNode {
  const trace = useContext(WaterfallTraceContext);
  const row = useContext(WaterfallRowContext);
  const expanded = Boolean(row?.value && trace?.expanded.has(row.value));
  return createElement(
    "button",
    {
      type: "button",
      "data-slot": "waterfall-indicator",
      "data-expanded": expanded ? "" : undefined,
      "aria-expanded": expanded ? "true" : "false",
      onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        if (row?.value) trace?.toggleExpand(row.value);
        onClick?.(e);
      },
      ...rest,
    },
    children,
  );
}
export function WaterfallMark({
  time,
  style,
  ...rest
}: ComponentPropsWithoutRef<"div"> & {
  readonly time?: number | undefined;
}): ReactNode {
  const ctx = useContext(WaterfallTraceContext);
  const [minT, maxT] = ctx?.range ?? [0, 100];
  const pct = time === undefined ? undefined : ((time - minT) / Math.max(1, maxT - minT)) * 100;
  return createElement("div", {
    "data-slot": "waterfall-mark",
    style:
      pct === undefined
        ? style
        : ({ "--waterfall-mark": `${pct}%`, left: `${pct}%`, ...style } as CSSProperties),
    ...rest,
  });
}

export { WaterfallContainer, WaterfallItem, WaterfallSpacer } from "./waterfall-parts";
export type { WaterfallRootProps } from "./waterfall-parts";
