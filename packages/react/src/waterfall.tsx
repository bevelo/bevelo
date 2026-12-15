/**
 * @stable
 */
import {
  createContext,
  createElement,
  Fragment,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  ComponentPropsWithoutRef,
  CSSProperties,
  FocusEvent as ReactFocusEvent,
  KeyboardEvent,
  ReactNode,
  Ref,
} from "react";
import type { Child, ChangeDetails, Description } from "@bevelo/core";
import {
  createDetails,
  formatNumber,
  waterfallTraceAxisTicks,
  waterfallTraceBarLabel,
  waterfallTraceBarStyle,
  waterfallTraceOffset,
  waterfallTraceTimeLabel,
} from "@bevelo/core";
import type { Scheduler } from "@bevelo/motion";
import { waterfallPrimitive } from "@bevelo/core/primitives/waterfall";
import type { WaterfallItem as WaterfallItemModel, WaterfallPlacement } from "@bevelo/core/primitives/waterfall";
import type { PrimitiveWaterfallApi } from "@bevelo/core/primitives/waterfall";
import { descriptionNode } from "./describe";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs, renderElement } from "./primitive";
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

/**
 * A number formatter for times: a function of milliseconds, or
 * `Intl.NumberFormat` options applied to them.
 */
export type NumberFormat = ((value: number) => string) | Intl.NumberFormatOptions;

/** What `getBarLabel` receives besides the span: its start and duration as
 * `format` and the locale show them. */
export interface WaterfallBarLabelDetails {
  /** When the span starts, formatted, like "120 ms". */
  readonly start: string;
  /** How long it lasts, formatted, like "340 ms". */
  readonly duration: string;
}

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
  onExpandedChange?:
    | ((expanded: string[], details: WaterfallExpandedChangeDetails) => void)
    | undefined;
  /** Active/selected span value. */
  value?: string | null;
  defaultValue?: string | null;
  onChange?: ((value: string) => void) | undefined;
  /** How times read on the axis and to screen readers: `Intl.NumberFormat`
   * options for milliseconds, or a function of them. */
  format?: NumberFormat | undefined;
  /** The locale times are formatted in. */
  locale?: string | undefined;
  /** What screen readers hear for a span's bar. */
  getBarLabel?:
    | ((item: WaterfallDataItem, details: WaterfallBarLabelDetails) => string)
    | undefined;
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

// How many rows a Page key moves, and how long a typed search stays open.
const PAGE_ROWS = 10;
const TYPEAHEAD_MS = 500;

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

/** Where a span sits in the tree: what a treegrid row announces about it. */
interface SpanPlace {
  readonly level: number;
  readonly posinset: number;
  readonly setsize: number;
  readonly parent: string | undefined;
  readonly hasChildren: boolean;
}

/** Why the expanded spans changed. */
export type WaterfallExpandedChangeReason = "trigger-press" | "list-navigation" | "imperative";

/** What an expansion change reports: why, and a `cancel()` that refuses it. */
export type WaterfallExpandedChangeDetails = ChangeDetails<WaterfallExpandedChangeReason>;

// A row's own cells, in order: its header first, then its gridcells. Cells of a
// waterfall nested inside the row belong to that one.
const CELL_SELECTOR = '[role="rowheader"], [role="gridcell"]';
const ROW_SELECTOR = '[data-slot="waterfall-row"]';

function cellsOf(row: HTMLElement): HTMLElement[] {
  return [...row.querySelectorAll<HTMLElement>(CELL_SELECTOR)].filter(
    (cell) => cell.closest(ROW_SELECTOR) === row,
  );
}

/** Where focus sits in the grid: a row, and the cell inside it when one has it. */
interface WaterfallFocus {
  readonly value: string;
  readonly column: number | undefined;
}

function spanKey(item: WaterfallDataItem): string {
  return item.value ?? item.id ?? "";
}

function placeSpans(items: readonly WaterfallDataItem[]): ReadonlyMap<string, SpanPlace> {
  const out = new Map<string, SpanPlace>();
  const walk = (list: readonly WaterfallDataItem[], level: number, parent: string | undefined) => {
    list.forEach((item, index) => {
      const key = spanKey(item);
      const hasChildren = item.children !== undefined && item.children.length > 0;
      if (key) out.set(key, { level, posinset: index + 1, setsize: list.length, parent, hasChildren });
      if (hasChildren) walk(item.children ?? [], level + 1, key || parent);
    });
  };
  walk(items, 1, undefined);
  return out;
}

interface WaterfallTraceContextValue {
  readonly range: readonly [number, number];
  readonly spansByValue: ReadonlyMap<string, WaterfallDataItem>;
  readonly places: ReadonlyMap<string, SpanPlace>;
  readonly expanded: ReadonlySet<string>;
  readonly toggleExpand: (val: string, event?: unknown) => void;
  readonly activeValue: string | undefined;
  readonly setActiveValue: (val: string) => void;
  /** What the bar of this span tells a screen reader. */
  readonly barLabel: (item: WaterfallDataItem | undefined) => string;
  /** The row carrying the one tab stop. */
  readonly tabStop: string | undefined;
  /** The cell of that row holding the stop instead, when one does. */
  readonly stopColumn: number | undefined;
  /** Whether every span above this one is open, so its row shows. */
  readonly shows: (val: string) => boolean;
}
const WaterfallTraceContext = /* @__PURE__ */ createContext<WaterfallTraceContextValue | null>(null);
const WaterfallRowContext = /* @__PURE__ */ createContext<{ readonly value: string; readonly item?: WaterfallDataItem | undefined } | null>(null);

/**
 * Which of the two components a props object asks for: span data (items with
 * a start, a duration or a value) is a trace, and so are children with no items
 * to place, since a masonry grid only renders the items it is given.
 */
function isTraceCompound(children: ReactNode | readonly Child[] | undefined, items: readonly (WaterfallItemModel | WaterfallDataItem)[] | undefined): boolean {
  if (Array.isArray(items) && items.some((x) => "start" in x || "duration" in x || "value" in x)) return true;
  const hasItems = Array.isArray(items) && items.length > 0;
  return !hasItems && children !== undefined && children !== null && children !== false;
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
    onChange,
    format,
    locale,
    getBarLabel,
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

  const places = useMemo(() => placeSpans(items as readonly WaterfallDataItem[]), [items]);

  // Times as the host's `format` (function or Intl options) and `locale` show
  // them, defaulting to the unit core picks: milliseconds, seconds or minutes.
  const timeLabel = (time: number): string => {
    if (typeof format === "function") return format(time);
    if (format !== undefined) {
      return formatNumber(time, { ...format, ...(locale === undefined ? {} : { locale }) });
    }
    if (locale !== undefined) {
      const size = Math.abs(time);
      const unit =
        size < 1000
          ? { unit: "millisecond", ms: 1, digits: Math.abs(time) < 10 ? 1 : 0 }
          : size < 60_000
            ? { unit: "second", ms: 1000, digits: 2 }
            : { unit: "minute", ms: 60_000, digits: 1 };
      return formatNumber(time / unit.ms, {
        style: "unit",
        unit: unit.unit,
        unitDisplay: "short",
        maximumFractionDigits: unit.digits,
        locale,
      });
    }
    return waterfallTraceTimeLabel(time);
  };
  const barLabel = (item: WaterfallDataItem | undefined): string => {
    if (item === undefined) return "";
    if (getBarLabel !== undefined) {
      return getBarLabel(item, {
        start: timeLabel(item.start ?? 0),
        duration: timeLabel(Math.max(0, item.duration ?? 0)),
      });
    }
    if (format === undefined && locale === undefined) return waterfallTraceBarLabel(item);
    return `Starts at ${timeLabel(item.start ?? 0)}, lasts ${timeLabel(Math.max(0, item.duration ?? 0))}`;
  };

  const [focus, setFocus] = useState<WaterfallFocus | undefined>(undefined);
  const rootRef = useRef<HTMLElement | null>(null);
  const rootRefs = useMemo(() => mergeRefs<HTMLElement>(ref, rootRef), [ref]);
  const pendingFocus = useRef<WaterfallFocus | null>(null);

  // The spans above one, innermost first.
  const ancestorsOf = (val: string): string[] => {
    const chain: string[] = [];
    for (let at = places.get(val)?.parent; at !== undefined; at = places.get(at)?.parent) {
      chain.push(at);
    }
    return chain;
  };
  const showsUnder = (val: string, open: readonly string[]): boolean =>
    ancestorsOf(val).every((ancestor) => open.includes(ancestor));
  const shows = (val: string): boolean => showsUnder(val, expandedList);

  const rowElements = (): HTMLElement[] => [
    ...(rootRef.current?.querySelectorAll<HTMLElement>(ROW_SELECTOR) ?? []),
  ];
  const rowElement = (val: string): HTMLElement | undefined =>
    rowElements().find((row) => row.dataset["value"] === val);

  // A row that is not rendered yet, because its parent only just opened, takes
  // focus after the render that adds it.
  const focusAt = (val: string, column: number | undefined): void => {
    setFocus({ value: val, column });
    const element = rowElement(val);
    if (element === undefined || element.hidden) {
      pendingFocus.current = { value: val, column };
      return;
    }
    const target = column === undefined ? element : (cellsOf(element)[column] ?? element);
    target.focus();
  };

  const writeExpanded = (next: readonly string[], why: WaterfallExpandedChangeDetails): boolean => {
    onExpandedChange?.([...next], why);
    if (why.canceled) return false;
    // A collapse that hides the row holding focus sends it to the outermost span
    // the collapse closed, which is where a person's attention already is.
    const held = focus?.value;
    if (
      held !== undefined &&
      !showsUnder(held, next) &&
      (rootRef.current?.contains(document.activeElement) ?? false)
    ) {
      const outermost = ancestorsOf(held)
        .reverse()
        .find((ancestor) => !next.includes(ancestor));
      if (outermost !== undefined) {
        setFocus({ value: outermost, column: undefined });
        pendingFocus.current = { value: outermost, column: undefined };
      }
    }
    if (controlledExpanded === undefined) setUncontrolledExpanded(next);
    return true;
  };
  const setOpen = (
    val: string,
    opening: boolean,
    reason: WaterfallExpandedChangeReason,
    event?: unknown,
  ): void => {
    if (!places.get(val)?.hasChildren || expandedList.includes(val) === opening) return;
    writeExpanded(
      opening ? [...expandedList, val] : expandedList.filter((x) => x !== val),
      createDetails<WaterfallExpandedChangeReason>({ reason, ...(event === undefined ? {} : { event }) }),
    );
  };
  const toggleExpand = (val: string, event?: unknown) => {
    setOpen(val, !expandedList.includes(val), "trigger-press", event);
  };
  const setActiveValue = (val: string) => {
    if (controlledValue === undefined) setUncontrolledValue(val);
    onChange?.(val);
  };

  useLayoutEffect(() => {
    const pending = pendingFocus.current;
    if (pending === null) return;
    const element = rowElement(pending.value);
    if (element === undefined || element.hidden) return;
    pendingFocus.current = null;
    const target =
      pending.column === undefined ? element : (cellsOf(element)[pending.column] ?? element);
    target.focus();
  });

  const visibleValues = visibleWaterfallRows(items as WaterfallData, expandedList)
    .map(({ item }) => spanKey(item))
    .filter((val) => shows(val));
  const tabStop = [focus?.value, activeValue, visibleValues[0]].find(
    (val) => val !== undefined && visibleValues.includes(val),
  );
  const stopColumn = tabStop !== undefined && tabStop === focus?.value ? focus.column : undefined;

  // Only a cell writes a cell's tabindex, so a render never resets the stop.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (root === null) return;
    const stopRow = tabStop === undefined || stopColumn === undefined ? undefined : rowElement(tabStop);
    const target = stopRow === undefined ? undefined : cellsOf(stopRow)[stopColumn as number];
    for (const cell of root.querySelectorAll<HTMLElement>(CELL_SELECTOR)) {
      cell.tabIndex = cell === target ? 0 : -1;
    }
  });

  // What typeahead matches: the span's label, else whatever its row shows.
  const nameOf = (val: string): string =>
    (spansByValue.get(val)?.label ?? rowElement(val)?.textContent ?? "").trim().toLowerCase();

  const latest = useRef({ expandedList, places, writeExpanded, setActiveValue, focusAt });
  latest.current = { expandedList, places, writeExpanded, setActiveValue, focusAt };
  const typeahead = useRef({ text: "", at: 0 });

  const {
    columns: _c,
    gap: _g,
    height: _h,
    label,
    onVisibleChange: _ov,
    scheduler: _s,
    render: _r,
    controller,
    onKeyDown: hostKeyDown,
    ...domProps
  } = rest as typeof rest & { onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void };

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
    const imperative = (): WaterfallExpandedChangeDetails =>
      createDetails<WaterfallExpandedChangeReason>({ reason: "imperative" });
    const expand = (val: string): void => {
      const current = latest.current.expandedList;
      if (!current.includes(val)) latest.current.writeExpanded([...current, val], imperative());
    };
    return {
      attach: () => {},
      visibleIds: () => [],
      placements: () => [],
      sync: () => {},
      onScroll: () => {},
      expandAll: () =>
        latest.current.writeExpanded(
          collectBranches(items as readonly WaterfallDataItem[]),
          imperative(),
        ),
      collapseAll: () => latest.current.writeExpanded([], imperative()),
      expand,
      collapse: (val) => {
        const current = latest.current.expandedList;
        if (current.includes(val)) {
          latest.current.writeExpanded(
            current.filter((x) => x !== val),
            imperative(),
          );
        }
      },
      isExpanded: (val) => latest.current.expandedList.includes(val),
      select: (val) => latest.current.setActiveValue(val),
      focus: (val) => latest.current.focusAt(val, undefined),
      reveal: (val) => {
        const ancestors: string[] = [];
        for (let at = latest.current.places.get(val)?.parent; at; at = latest.current.places.get(at)?.parent) {
          ancestors.push(at);
        }
        const current = latest.current.expandedList;
        const missing = ancestors.filter((a) => !current.includes(a));
        if (missing.length > 0) latest.current.writeExpanded([...current, ...missing], imperative());
        latest.current.focusAt(val, undefined);
      },
    };
  }, [items]);
  useControllerAttach(controller, traceApi);

  // Rows move with the arrows, Home, End and Page keys; a row's cells are the
  // same movement one level in, so Right enters them, Left leaves them, and Up
  // and Down keep the column.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    hostKeyDown?.(event);
    if (event.defaultPrevented || event.altKey) return;
    const target = event.target as HTMLElement;
    const row = target.closest<HTMLElement>(ROW_SELECTOR);
    if (row === null) return;
    const cells = cellsOf(row);
    const column = target === row ? undefined : cells.indexOf(target);
    // A key inside a cell's own controls, like a link, stays theirs.
    if (column === -1) return;
    const val = row.dataset["value"] ?? "";
    const place = places.get(val);
    const isExpanded = expandedList.includes(val);
    const order = visibleValues;
    const index = order.indexOf(val);
    const mod = event.ctrlKey || event.metaKey;
    const moveRow = (to: number): void => {
      const next = order[Math.max(0, Math.min(order.length - 1, to))];
      if (next !== undefined) focusAt(next, column);
    };
    const focusCell = (to: number): void => {
      const cell = cells[to];
      if (cell) {
        setFocus({ value: val, column: to });
        cell.focus();
      }
    };
    const rtl = (row.closest("[dir]")?.getAttribute("dir") ?? "").toLowerCase() === "rtl";
    const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
    const key =
      rtl && horizontal ? (event.key === "ArrowLeft" ? "ArrowRight" : "ArrowLeft") : event.key;
    if (key === "ArrowDown" && !mod) {
      moveRow(index + 1);
    } else if (key === "ArrowUp" && !mod) {
      moveRow(index - 1);
    } else if (key === "PageDown") {
      moveRow(index + PAGE_ROWS);
    } else if (key === "PageUp") {
      moveRow(index - PAGE_ROWS);
    } else if (key === "Home") {
      if (column !== undefined && !mod) focusCell(0);
      else moveRow(0);
    } else if (key === "End") {
      if (column !== undefined && !mod) focusCell(cells.length - 1);
      else moveRow(order.length - 1);
    } else if (key === "ArrowRight" && !mod) {
      if (column === undefined && place?.hasChildren && !isExpanded) {
        setOpen(val, true, "list-navigation", event.nativeEvent);
      } else {
        focusCell(column === undefined ? 0 : column + 1);
      }
    } else if (key === "ArrowLeft" && !mod) {
      if (column !== undefined && column > 0) {
        focusCell(column - 1);
      } else if (column === 0) {
        setFocus({ value: val, column: undefined });
        row.focus();
      } else if (isExpanded) {
        setOpen(val, false, "list-navigation", event.nativeEvent);
      } else if (place?.parent !== undefined) {
        focusAt(place.parent, undefined);
      } else {
        return;
      }
    } else if (
      !mod &&
      // A space is part of a search while one is open, and selects otherwise.
      (event.key === "Enter" || (event.key === " " && Date.now() - typeahead.current.at >= TYPEAHEAD_MS))
    ) {
      setActiveValue(val);
    } else if (event.key.length === 1 && !mod) {
      const now = Date.now();
      const text =
        (now - typeahead.current.at < TYPEAHEAD_MS ? typeahead.current.text : "") +
        event.key.toLowerCase();
      typeahead.current = { text, at: now };
      const from = text.length === 1 ? index + 1 : index;
      let hit: string | undefined;
      for (let step = 0; step < order.length; step += 1) {
        const candidate = order[(from + step) % order.length];
        if (candidate !== undefined && nameOf(candidate).startsWith(text)) {
          hit = candidate;
          break;
        }
      }
      if (hit === undefined) return;
      focusAt(hit, undefined);
    } else {
      return;
    }
    event.preventDefault();
  };

  // The tab stop follows focus, however it arrived: a press, a Tab, or a key.
  const onFocusIn = (event: ReactFocusEvent<HTMLDivElement>): void => {
    const target = event.target as HTMLElement;
    const row = target.closest<HTMLElement>(ROW_SELECTOR);
    if (row === null) return;
    const val = row.dataset["value"] ?? "";
    if (target === row) {
      setFocus({ value: val, column: undefined });
      return;
    }
    const column = cellsOf(row).indexOf(target);
    if (column !== -1) setFocus({ value: val, column });
  };

  const expanded = useMemo(() => new Set(expandedList), [expandedList]);
  const traceContextValue = useMemo(
    () => ({
      range,
      spansByValue,
      places,
      expanded,
      toggleExpand,
      activeValue,
      setActiveValue,
      barLabel,
      tabStop,
      stopColumn,
      shows,
    }),
    [
      range,
      spansByValue,
      places,
      expanded,
      toggleExpand,
      activeValue,
      setActiveValue,
      barLabel,
      tabStop,
      stopColumn,
      shows,
    ],
  );

  return createElement(
    WaterfallTraceContext.Provider,
    { value: traceContextValue },
    createElement(
      "div",
      {
        role: "treegrid",
        "data-slot": "waterfall",
        ...(label ? { "aria-label": label } : {}),
        className,
        style,
        ...domProps,
        ref: rootRefs as Ref<HTMLDivElement>,
        onKeyDown,
        onFocus: onFocusIn,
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
    onChange: _onChange,
    format: _format,
    locale: _locale,
    getBarLabel: _getBarLabel,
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
      expand: () => {},
      collapse: () => {},
      isExpanded: () => false,
      select: () => {},
      focus: () => {},
      reveal: () => {},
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
    render,
  ) as ReactNode;
}

Waterfall.displayName = "waterfall";

export type WaterfallApi = PrimitiveWaterfallApi & {
  expandAll(): void;
  collapseAll(): void;
  /** Opens one span (trace mode). */
  expand(value: string): void;
  /** Closes one span (trace mode). */
  collapse(value: string): void;
  /** Whether a span is open (trace mode). */
  isExpanded(value: string): boolean;
  /** Selects one span, as pressing its row does (trace mode). */
  select(value: string): void;
  /** Moves focus to a rendered span's row (trace mode). */
  focus(value: string): void;
  /** Opens a span's ancestors and focuses its row (trace mode). */
  reveal(value: string): void;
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
  style,
  render,
  ...rest
}: ComponentPropsWithoutRef<"div"> & {
  readonly value?: string | undefined;
  /** Replace the row's element. It receives the row's props and state. */
  readonly render?: RenderProp<PartElementProps<Record<string, unknown>>, Record<string, unknown>> | undefined;
}): ReactNode {
  const ctx = useContext(WaterfallTraceContext);
  const item = ctx?.spansByValue.get(value);
  const selected = Boolean(value && ctx?.activeValue === value);
  const place = ctx?.places.get(value);
  // A row under a span that is closed stays in the page but out of the
  // accessibility tree, so a host may render every span and let the component
  // decide which ones show.
  const hidden = ctx !== null && value !== "" && !ctx.shows(value);
  const state = {
    value,
    item,
    selected,
    expanded: Boolean(ctx?.expanded.has(value)),
    level: place?.level,
    posinset: place?.posinset,
    setsize: place?.setsize,
  } as Record<string, unknown>;
  const rowContextValue = useMemo(() => ({ value, item }), [value, item]);
  return createElement(
    WaterfallRowContext.Provider,
    { value: rowContextValue },
    renderElement(
      "div",
      {
        role: "row",
        "data-slot": "waterfall-row",
        "data-value": value,
        "aria-selected": selected ? "true" : undefined,
        "data-selected": selected ? "" : undefined,
        ...(hidden ? { hidden: true } : {}),
        ...(place === undefined
          ? {}
          : {
              "aria-level": place.level,
              "aria-posinset": place.posinset,
              "aria-setsize": place.setsize,
              ...(place.hasChildren
                ? { "aria-expanded": ctx?.expanded.has(value) ? "true" : "false" }
                : {}),
            }),
        ...(ctx
          ? { tabIndex: ctx.tabStop === value && ctx.stopColumn === undefined ? 0 : -1 }
          : {}),
        style:
          ctx === null
            ? style
            : ({
                "--waterfall-level": place?.level ?? 1,
                ...waterfallTraceBarStyle(item, ctx.range),
                ...style,
              } as CSSProperties),
        ...rest,
        onClick: (e: React.MouseEvent<HTMLDivElement>) => {
          if (value) ctx?.setActiveValue(value);
          onClick?.(e);
        },
        children,
      },
      render,
      state,
    ),
  );
}
export function WaterfallRowHeader(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { role: "rowheader", "data-slot": "waterfall-row-header", ...props });
}
export function WaterfallCell(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { role: "gridcell", "data-slot": "waterfall-cell", ...props });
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
  const ticks = waterfallTraceAxisTicks(
    (ctx?.range ?? [0, 100]) as readonly [number, number],
    maxTicks,
  );
  return createElement(
    "div",
    // The axis repeats what every row's name already spells out, and a tick is
    // a line of text with nothing to act on.
    { "data-slot": "waterfall-axis", "aria-hidden": "true", ...rest },
    typeof children === "function"
      ? children({ ticks })
      : (children ??
          ticks.map((tick) =>
            createElement(WaterfallTick, { key: tick.time, time: tick.time }, tick.label),
          )),
  );
}
export function WaterfallTick({
  time,
  children,
  style,
  ...rest
}: ComponentPropsWithoutRef<"span"> & { readonly time: number }): ReactNode {
  const ctx = useContext(WaterfallTraceContext);
  const percent = waterfallTraceOffset(time, (ctx?.range ?? [0, 100]) as readonly [number, number]);
  return createElement(
    "span",
    {
      "data-slot": "waterfall-tick",
      style: {
        "--waterfall-tick": `${percent}%`,
        left: `${percent}%`,
        ...style,
      } as CSSProperties,
      ...rest,
    },
    children,
  );
}
export function WaterfallBar({
  style,
  render,
  ...rest
}: ComponentPropsWithoutRef<"div"> & {
  /** Replace the bar's element. It receives the bar's props and state. */
  readonly render?: RenderProp<PartElementProps<Record<string, unknown>>, Record<string, unknown>> | undefined;
}): ReactNode {
  const trace = useContext(WaterfallTraceContext);
  const row = useContext(WaterfallRowContext);
  return renderElement(
    "div",
    {
      "data-slot": "waterfall-bar",
      // The bar is the row's cell on the time axis: its name says what the
      // drawing cannot.
      ...(row === null
        ? {}
        : {
            role: "gridcell",
            "aria-label":
              trace === null ? waterfallTraceBarLabel(row.item) : trace.barLabel(row.item),
          }),
      style:
        trace === null
          ? style
          : ({ ...waterfallTraceBarStyle(row?.item, trace.range), ...style } as CSSProperties),
      ...rest,
    },
    render,
    { item: row?.item } as Record<string, unknown>,
  );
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
      // The row carries aria-expanded, so the arrow is decoration, and it is
      // out of the tab order because the row is the tab stop.
      "aria-hidden": "true",
      tabIndex: -1,
      "data-slot": "waterfall-indicator",
      "data-expanded": expanded ? "" : undefined,
      "aria-expanded": expanded ? "true" : "false",
      onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        if (row?.value) trace?.toggleExpand(row.value, e.nativeEvent);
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
  const percent =
    time === undefined
      ? undefined
      : waterfallTraceOffset(time, (ctx?.range ?? [0, 100]) as readonly [number, number]);
  return createElement("div", {
    "data-slot": "waterfall-mark",
    style:
      percent === undefined
        ? style
        : ({ "--waterfall-mark": `${percent}%`, left: `${percent}%`, ...style } as CSSProperties),
    ...rest,
  });
}

// The compatibility names for this entry.
export * from "./compat/waterfall";
