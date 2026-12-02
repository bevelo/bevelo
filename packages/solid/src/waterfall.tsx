// A waterfall (masonry) grid on Solid's headless path.
//
// `waterfallPrimitive` owns the placement maths and the scroll report; Solid owns
// every element. The wrapper hands the primitive the container node (`attach`) so
// its own scroll listener can report the visible id set, and renders one `item`
// part per placement with the host's child at the same position.
//
// `children` is a `Child[]` description or Solid nodes. A description is
// rendered through the shared converter; anything else is placed positionally.
//
// Span data (items with a start, a duration or a value), or children with no
// items to place, renders the trace instead: a treegrid whose rows the host
// composes from the compound parts below. The trace root keeps the expanded and
// selected spans and hands the parts their time range through context.
//
// @stable — follows semver.

import { For, Show, createContext, createMemo, createSignal, splitProps, useContext } from "solid-js";
import type { Accessor, JSX } from "solid-js";
import {
  isDescription,
  isWaterfallTrace,
  toggleWaterfallTraceExpanded,
  waterfallTraceBarStyle,
  waterfallTraceBranches,
  waterfallTraceIndex,
  waterfallTraceOffset,
  waterfallTraceRange,
  waterfallTraceRows,
  waterfallTraceTicks,
} from "@bevelo/core";
import type { Child, WaterfallData, WaterfallDataItem, WaterfallTickData, WaterfallTraceRow } from "@bevelo/core";
import { waterfallPrimitive } from "@bevelo/core/primitives/waterfall";
import type {
  PrimitiveWaterfallApi,
  PrimitiveWaterfallOptions,
  WaterfallItem,
  WaterfallPlacement,
} from "@bevelo/core/primitives/waterfall";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";
import { descriptionNodes } from "./headless-props";

export type { WaterfallData, WaterfallDataItem, WaterfallTickData, WaterfallTraceRow };

/** The rows an expansion shows, or a scroll window's slice of a flat row list. */
export const visibleWaterfallRows = waterfallTraceRows;

/** The waterfall's api: the placement channel, plus expanding every trace branch or none. */
export type WaterfallApi = PrimitiveWaterfallApi & {
  expandAll(): void;
  collapseAll(): void;
};

// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_ITEMS: readonly never[] = [];

export type WaterfallProps = {
  /** The items to place: masonry items with their heights, or a trace's spans. */
  items?: readonly (WaterfallItem | WaterfallDataItem)[];
  /** How many equal columns to use. */
  columns?: number;
  /** Vertical gap between stacked items, in pixels. */
  gap?: number;
  /** Height of the scroll container, in pixels. 0 (the default) grows with the content. */
  height?: number;
  /** The container's accessible name. */
  label?: string;
  /** Reports the visible id set whenever it changes on scroll. */
  onVisibleChange?: (ids: string[]) => void;
  /** Frame injection for scroll coalescing. */
  scheduler?: PrimitiveWaterfallOptions["scheduler"];
  /** Visible time window `[start, end]` in trace mode. */
  range?: readonly [number, number] | undefined;
  /** The expanded span values. A present value makes expansion controlled. */
  expanded?: readonly string[] | undefined;
  /** What is expanded when the host does not control it. */
  defaultExpanded?: readonly string[] | undefined;
  /** Reports the next expanded values. */
  onExpandedChange?: ((expanded: string[]) => void) | undefined;
  /** The selected span value. A present value makes selection controlled. */
  value?: string | null | undefined;
  /** What is selected when the host does not control it. */
  defaultValue?: string | null | undefined;
  /** Reports the span a press selected. */
  onChange?: ((value: string) => void) | undefined;
  /** Item content, positionally: children[i] is items[i]; or a trace's compound rows. */
  children?: JSX.Element | readonly Child[];
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the container's element. It receives the part's props and state. */
  render?: HeadlessPartRender<Record<string, unknown>>;
  /** The container element. */
  ref?: HTMLElement | ((element: HTMLElement) => void);
  /** Receives the component's api (`placements`, `visibleIds`, `sync`, `expandAll`, `collapseAll`) while mounted. */
  controller?: Controller<WaterfallApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type WaterfallHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

const OPTION_KEYS = [
  "items",
  "columns",
  "gap",
  "height",
  "label",
  "onVisibleChange",
  "scheduler",
  "children",
  "render",
  "ref",
  "controller",
  "range",
  "expanded",
  "defaultExpanded",
  "onExpandedChange",
  "value",
  "defaultValue",
  "onChange",
] as const;

/** One item's content: children[position], description-converted when it is one. */
function childAt(
  children: JSX.Element | readonly Child[] | undefined,
  position: number,
): JSX.Element {
  if (children === undefined || children === null) {
    return undefined;
  }
  const list: readonly unknown[] = Array.isArray(children)
    ? (children as readonly unknown[])
    : [children];
  const child = list[position];
  if (child === null || child === undefined || child === false) {
    return undefined;
  }
  if (typeof child === "string" || typeof child === "number") {
    return child;
  }
  if (isDescription(child)) {
    return descriptionNodes([child as Child]);
  }
  return child as JSX.Element;
}

/** One placed item; a component so the placement keeps a stable identity. */
function WaterfallItemNode(props: {
  readonly handle: WaterfallHandle;
  readonly position: number;
  readonly placement: WaterfallPlacement;
  readonly children: JSX.Element;
}): JSX.Element {
  return usePart(
    props.handle,
    "item",
    () => ({ children: props.children }),
    undefined,
    { index: props.position },
  );
}

export function Waterfall(props: WaterfallProps): JSX.Element {
  // `in` asks whether children were given without creating them outside the
  // trace's context.
  const trace = createMemo(() => isWaterfallTrace(props.items, "children" in props));
  return (
    <Show when={trace()} fallback={<WaterfallMasonryRoot {...props} />}>
      <WaterfallTraceRoot {...props} />
    </Show>
  );
}

function WaterfallMasonryRoot(props: WaterfallProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  const handle = usePrimitive(waterfallPrimitive, () => ({
    items: (local.items ?? EMPTY_ITEMS) as readonly WaterfallItem[],
    columns: local.columns ?? 2,
    gap: local.gap ?? 8,
    height: local.height ?? 0,
    label: local.label ?? "",
    ...(local.onVisibleChange === undefined ? {} : { onVisibleChange: local.onVisibleChange }),
    ...(local.scheduler === undefined ? {} : { scheduler: local.scheduler }),
  }));
  const api = handle.api;
  useControllerAttach<WaterfallApi>(local.controller, { ...api, expandAll: () => {}, collapseAll: () => {} });

  const placements = createMemo(() => {
    handle.revision();
    return api.placements();
  });

  const spacer = usePart(handle, "spacer");

  // Built once: each item follows the primitive through its own part.
  const content = [
    <For each={placements()}>
      {(placement, position) => (
        <WaterfallItemNode
          handle={handle as WaterfallHandle}
          position={position()}
          placement={placement}
          children={childAt(local.children, position())}
        />
      )}
    </For>,
    spacer,
  ];

  return usePart(
    handle,
    "root",
    () => ({ ...element, ...(local.ref === undefined ? {} : { ref: local.ref }), children: content }),
    local.render,
  );
}

/** A controller for a `Waterfall`: its api, once the container is mounted. */
export function createWaterfallController(): Controller<WaterfallApi> {
  return createController<WaterfallApi>();
}

interface TraceContextValue {
  readonly range: Accessor<readonly [number, number]>;
  readonly spans: Accessor<ReadonlyMap<string, WaterfallDataItem>>;
  readonly expanded: Accessor<ReadonlySet<string>>;
  readonly value: Accessor<string | undefined>;
  toggle(value: string): void;
  select(value: string): void;
}

const TraceContext = createContext<TraceContextValue>();
const RowContext = createContext<Accessor<string>>();

const FALLBACK_RANGE: readonly [number, number] = [0, 100];
const NO_SPANS: WaterfallData = [];

function rangeOf(context: TraceContextValue | undefined): readonly [number, number] {
  return context?.range() ?? FALLBACK_RANGE;
}

function WaterfallTraceRoot(props: WaterfallProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);
  const [ownExpanded, setOwnExpanded] = createSignal<readonly string[]>(local.defaultExpanded ?? []);
  const [ownValue, setOwnValue] = createSignal<string | null | undefined>(local.defaultValue);
  const expandedList = (): readonly string[] => local.expanded ?? ownExpanded();
  const spanItems = (): WaterfallData => (local.items ?? NO_SPANS) as WaterfallData;
  const spans = createMemo(() => waterfallTraceIndex(spanItems()));

  const setExpanded = (next: string[]): void => {
    if (local.expanded === undefined) setOwnExpanded(next);
    local.onExpandedChange?.(next);
  };

  const context: TraceContextValue = {
    range: createMemo(() => waterfallTraceRange(spans().values(), local.range)),
    spans,
    expanded: createMemo(() => new Set(expandedList())),
    value: () => (local.value === undefined ? ownValue() : local.value) ?? undefined,
    toggle: (value) => setExpanded(toggleWaterfallTraceExpanded(expandedList(), value)),
    select: (value) => {
      if (local.value === undefined) setOwnValue(value);
      local.onChange?.(value);
    },
  };

  useControllerAttach<WaterfallApi>(local.controller, {
    attach: () => {},
    visibleIds: () => [],
    placements: () => [],
    sync: () => {},
    onScroll: () => {},
    expandAll: () => setExpanded(waterfallTraceBranches(spanItems())),
    collapseAll: () => setExpanded([]),
  });

  return (
    <TraceContext.Provider value={context}>
      <div
        role="treegrid"
        data-slot="waterfall"
        aria-label={local.label || undefined}
        {...(element as JSX.HTMLAttributes<HTMLDivElement>)}
        ref={local.ref as HTMLDivElement | ((element: HTMLDivElement) => void) | undefined}
      >
        {local.children as JSX.Element}
      </div>
    </TraceContext.Provider>
  );
}

type DivProps = JSX.HTMLAttributes<HTMLDivElement>;

/** The header row of a trace. */
export function WaterfallHeaderRow(props: DivProps): JSX.Element {
  return <div role="row" data-slot="waterfall-header-row" {...props} />;
}

/** A column header in the header row. */
export function WaterfallColumnHeader(props: DivProps): JSX.Element {
  return <div role="columnheader" data-slot="waterfall-column-header" {...props} />;
}

/** A row's header cell: the span's label and its indicator. */
export function WaterfallRowHeader(props: DivProps): JSX.Element {
  return <div role="rowheader" data-slot="waterfall-row-header" {...props} />;
}

/** A plain cell in a row. */
export function WaterfallCell(props: DivProps): JSX.Element {
  return <div role="cell" data-slot="waterfall-cell" {...props} />;
}

/** One span's row. A press selects it. */
export function WaterfallRow(props: DivProps & { readonly value?: string | undefined }): JSX.Element {
  const [local, rest] = splitProps(props, ["value", "children", "onClick"]);
  const context = useContext(TraceContext);
  const value = (): string => local.value ?? "";
  const selected = (): boolean => Boolean(value() && context?.value() === value());
  return (
    <RowContext.Provider value={value}>
      <div
        role="row"
        data-slot="waterfall-row"
        data-value={value()}
        aria-selected={selected() ? "true" : undefined}
        data-selected={selected() ? "" : undefined}
        onClick={(event) => {
          if (value()) context?.select(value());
          const handler = local.onClick;
          if (typeof handler === "function") handler(event);
        }}
        {...rest}
      >
        {local.children}
      </div>
    </RowContext.Provider>
  );
}

/** The time axis. A children function receives `{ ticks }` to render them. */
export function WaterfallAxis(
  props: Omit<DivProps, "children"> & {
    readonly maxTicks?: number | undefined;
    readonly children?: JSX.Element | ((state: { readonly ticks: readonly WaterfallTickData[] }) => JSX.Element);
  },
): JSX.Element {
  const [local, rest] = splitProps(props, ["maxTicks", "children"]);
  const context = useContext(TraceContext);
  const content = (): JSX.Element => {
    const children = local.children;
    return typeof children === "function"
      ? (children as (state: { readonly ticks: readonly WaterfallTickData[] }) => JSX.Element)({
          ticks: waterfallTraceTicks(rangeOf(context), local.maxTicks),
        })
      : children;
  };
  return (
    <div data-slot="waterfall-axis" {...rest}>
      {content()}
    </div>
  );
}

/** One tick, placed at its time on the axis. */
export function WaterfallTick(props: JSX.HTMLAttributes<HTMLSpanElement> & { readonly time: number }): JSX.Element {
  const [local, rest] = splitProps(props, ["time", "style"]);
  const context = useContext(TraceContext);
  const offset = (): string => `${waterfallTraceOffset(local.time, rangeOf(context))}%`;
  return (
    <span
      data-slot="waterfall-tick"
      style={{ "--waterfall-tick": offset(), left: offset(), ...(local.style as JSX.CSSProperties | undefined) }}
      {...rest}
    />
  );
}

/** The row's span as a bar: `--waterfall-start` and `--waterfall-size` place it. */
export function WaterfallBar(props: DivProps): JSX.Element {
  const [local, rest] = splitProps(props, ["style"]);
  const context = useContext(TraceContext);
  const row = useContext(RowContext);
  return (
    <div
      data-slot="waterfall-bar"
      style={{
        ...waterfallTraceBarStyle(row ? context?.spans().get(row()) : undefined, rangeOf(context)),
        ...(local.style as JSX.CSSProperties | undefined),
      }}
      {...rest}
    />
  );
}

/** The row's expand toggle. A press toggles the span without selecting the row. */
export function WaterfallIndicator(props: JSX.ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element {
  const [local, rest] = splitProps(props, ["children", "onClick"]);
  const context = useContext(TraceContext);
  const row = useContext(RowContext);
  const expanded = (): boolean => Boolean(row?.() && context?.expanded().has(row()));
  return (
    <button
      type="button"
      data-slot="waterfall-indicator"
      data-expanded={expanded() ? "" : undefined}
      aria-expanded={expanded() ? "true" : "false"}
      onClick={(event) => {
        event.stopPropagation();
        if (row?.()) context?.toggle(row());
        const handler = local.onClick;
        if (typeof handler === "function") handler(event);
      }}
      {...rest}
    >
      {local.children}
    </button>
  );
}

/** A marker at a moment on the axis, such as a page event. */
export function WaterfallMark(props: DivProps & { readonly time?: number | undefined }): JSX.Element {
  const [local, rest] = splitProps(props, ["time", "style"]);
  const context = useContext(TraceContext);
  const style = (): JSX.CSSProperties | undefined => {
    const own = local.style as JSX.CSSProperties | undefined;
    if (local.time === undefined) return own;
    const offset = `${waterfallTraceOffset(local.time, rangeOf(context))}%`;
    return { "--waterfall-mark": offset, left: offset, ...own };
  };
  return <div data-slot="waterfall-mark" style={style()} {...rest} />;
}
