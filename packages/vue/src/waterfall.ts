// The Vue adapter for `Waterfall`: the primitive owns the
// placement machine; the channel measures the container; Vue owns the elements.
//
// Span data (items with a start, a duration or a value), or slot content with
// no items to place, renders the trace instead: a treegrid whose rows the host
// composes from the compound parts below. The trace root keeps the expanded
// and selected spans (`v-model:expanded`, `v-model`) and hands the parts their
// time range through provide/inject.
//
// @stable — follows semver.

import { computed, defineComponent, h, inject, provide, ref } from "vue";
import type { ComputedRef, InjectionKey, PropType, SlotsType, VNodeChild } from "vue";
import {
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
import type { WaterfallData, WaterfallDataItem, WaterfallTickData, WaterfallTraceRow } from "@bevelo/core";
import { waterfallPrimitive } from "@bevelo/core/primitives/waterfall";
import type { PrimitiveWaterfallApi, WaterfallItem, WaterfallPlacement } from "@bevelo/core/primitives/waterfall";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

export type { WaterfallData, WaterfallDataItem, WaterfallTickData, WaterfallTraceRow };

/** The rows an expansion shows, or a scroll window's slice of a flat row list. */
export const visibleWaterfallRows = waterfallTraceRows;

/** The waterfall's api: the placement channel, plus expanding every trace branch or none. */
export type WaterfallApi = PrimitiveWaterfallApi & {
  expandAll(): void;
  collapseAll(): void;
};

const schema = vueOptions(waterfallPrimitive);

const NO_ITEMS: readonly never[] = [];

interface TraceContext {
  readonly range: ComputedRef<readonly [number, number]>;
  readonly spans: ComputedRef<ReadonlyMap<string, WaterfallDataItem>>;
  readonly expanded: ComputedRef<ReadonlySet<string>>;
  readonly value: ComputedRef<string | undefined>;
  toggle(value: string): void;
  select(value: string): void;
}

const TRACE: InjectionKey<TraceContext> = Symbol("waterfall.trace");
const ROW: InjectionKey<{ readonly value: string }> = Symbol("waterfall.row");

const FALLBACK_RANGE: readonly [number, number] = [0, 100];

export const Waterfall = defineComponent({
  name: "Waterfall",
  inheritAttrs: false,
  props: {
    ...schema.props,
    /** The items to place: masonry items, or a trace's spans. */
    items: { type: Array as PropType<readonly (WaterfallItem | WaterfallDataItem)[]>, required: false },
    columns: { type: Number, required: false },
    gap: { type: Number, required: false },
    height: { type: Number, required: false },
    label: { type: String, required: false },
    scheduler: { type: Object, required: false },
    /** Visible time window `[start, end]` in trace mode. */
    range: { type: Array as unknown as PropType<readonly [number, number]>, required: false },
    /** Expanded span values; `v-model:expanded` keeps them in step. */
    expanded: { type: Array as PropType<readonly string[]>, required: false },
    defaultExpanded: { type: Array as PropType<readonly string[]>, required: false },
    /** The selected span value; `v-model` keeps it in step. */
    modelValue: { type: String as PropType<string | null>, required: false, default: undefined },
    defaultValue: { type: String as PropType<string | null>, required: false, default: undefined },
  },
  emits: {
    ...schema.emits,
    expandedChange: (_expanded: string[]) => true,
    "update:expanded": (_expanded: string[]) => true,
    change: (_value: string) => true,
    "update:modelValue": (_value: string) => true,
  },
  setup(props, { attrs, slots, emit, expose }) {
    const trace = computed(() =>
      isWaterfallTrace(props.items as readonly object[] | undefined, slots.default !== undefined),
    );
    const handle = usePrimitive(waterfallPrimitive, schema.bind(props, () => ({
      items: trace.value ? NO_ITEMS : ((props.items ?? NO_ITEMS) as readonly WaterfallItem[]),
      columns: props.columns ?? 2,
      gap: props.gap ?? 8,
      height: props.height ?? 0,
      label: props.label ?? "",
    })));
    const placementApi = handle.api as PrimitiveWaterfallApi;

    const ownExpanded = ref<readonly string[]>(props.defaultExpanded ?? []);
    const ownValue = ref<string | null | undefined>(props.defaultValue);
    const expandedList = computed(() => props.expanded ?? ownExpanded.value);
    const spanItems = computed(() => (trace.value ? (props.items ?? []) : []) as WaterfallData);
    const spans = computed(() => waterfallTraceIndex(spanItems.value));

    const setExpanded = (next: string[]): void => {
      if (props.expanded === undefined) ownExpanded.value = next;
      emit("update:expanded", next);
      emit("expandedChange", next);
    };

    const context: TraceContext = {
      range: computed(() => waterfallTraceRange(spans.value.values(), props.range)),
      spans,
      expanded: computed(() => new Set(expandedList.value)),
      value: computed(() => (props.modelValue === undefined ? ownValue.value : props.modelValue) ?? undefined),
      toggle: (value) => setExpanded(toggleWaterfallTraceExpanded(expandedList.value, value)),
      select: (value) => {
        if (props.modelValue === undefined) ownValue.value = value;
        emit("update:modelValue", value);
        emit("change", value);
      },
    };
    provide(TRACE, context);

    const api: WaterfallApi = {
      attach: (channel) => placementApi.attach(channel),
      visibleIds: () => placementApi.visibleIds(),
      placements: () => placementApi.placements(),
      onScroll: () => placementApi.onScroll(),
      sync: () => placementApi.sync(),
      expandAll: () => {
        if (trace.value) setExpanded(waterfallTraceBranches(spanItems.value));
      },
      collapseAll: () => {
        if (trace.value) setExpanded([]);
      },
    };
    expose({ api });

    return () => {
      if (trace.value) {
        return h(
          "div",
          {
            role: "treegrid",
            "data-slot": "waterfall",
            ...(props.label ? { "aria-label": props.label } : {}),
            ...attrs,
          },
          slots.default?.(),
        );
      }
      void handle.revision.value;
      const placements = placementApi.placements() as readonly WaterfallPlacement[];
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "ref") continue;
        host[key] = value;
      }
      const items: VNodeChild[] = [];
      const slotNodes = slots.default?.() ?? [];
      for (let position = 0; position < placements.length; position += 1) {
        const placement = placements[position];
        if (placement === undefined) {
          continue;
        }
        items.push(
          renderPart(
            handle,
            "item",
            { key: placement.id },
            slotNodes[position] !== undefined ? [slotNodes[position]] : undefined,
            { index: position },
          ),
        );
      }
      items.push(renderPart(handle, "spacer", { key: "spacer" }));
      return renderPart(handle, "root", host, items);
    };
  },
});

/** Props for `Waterfall`. */
export type WaterfallProps = InstanceType<typeof Waterfall>["$props"];

function rangeOf(context: TraceContext | undefined): readonly [number, number] {
  return context?.range.value ?? FALLBACK_RANGE;
}

/** A plain element with a role and a `data-slot`, around the default slot. */
function staticPart(name: string, role: string | undefined, slot: string) {
  return defineComponent({
    name,
    setup(_props, { slots }) {
      return () => h("div", { ...(role === undefined ? {} : { role }), "data-slot": slot }, slots.default?.());
    },
  });
}

/** The header row of a trace. */
export const WaterfallHeaderRow = staticPart("WaterfallHeaderRow", "row", "waterfall-header-row");
/** A column header in the header row. */
export const WaterfallColumnHeader = staticPart("WaterfallColumnHeader", "columnheader", "waterfall-column-header");
/** A row's header cell: the span's label and its indicator. */
export const WaterfallRowHeader = staticPart("WaterfallRowHeader", "rowheader", "waterfall-row-header");
/** A plain cell in a row. */
export const WaterfallCell = staticPart("WaterfallCell", "cell", "waterfall-cell");

/** One span's row. A press selects it. */
export const WaterfallRow = defineComponent({
  name: "WaterfallRow",
  props: { value: { type: String, default: "" } },
  setup(props, { slots }) {
    const context = inject(TRACE, undefined);
    provide(ROW, {
      get value() {
        return props.value;
      },
    });
    return () => {
      const selected = Boolean(props.value && context?.value.value === props.value);
      return h(
        "div",
        {
          role: "row",
          "data-slot": "waterfall-row",
          "data-value": props.value,
          "aria-selected": selected ? "true" : undefined,
          "data-selected": selected ? "" : undefined,
          onClick: () => {
            if (props.value) context?.select(props.value);
          },
        },
        slots.default?.(),
      );
    };
  },
});

/** The time axis. Its default slot receives `{ ticks }` to render them. */
export const WaterfallAxis = defineComponent({
  name: "WaterfallAxis",
  props: { maxTicks: { type: Number, required: false } },
  slots: Object as SlotsType<{ default?: (scope: { readonly ticks: readonly WaterfallTickData[] }) => VNodeChild }>,
  setup(props, { slots }) {
    const context = inject(TRACE, undefined);
    return () =>
      h("div", { "data-slot": "waterfall-axis" }, [slots.default?.({ ticks: waterfallTraceTicks(rangeOf(context), props.maxTicks) })]);
  },
});

/** One tick, placed at its time on the axis. */
export const WaterfallTick = defineComponent({
  name: "WaterfallTick",
  props: { time: { type: Number, required: true } },
  setup(props, { slots }) {
    const context = inject(TRACE, undefined);
    return () => {
      const offset = `${waterfallTraceOffset(props.time, rangeOf(context))}%`;
      return h("span", { "data-slot": "waterfall-tick", style: { "--waterfall-tick": offset, left: offset } }, slots.default?.());
    };
  },
});

/** The row's span as a bar: `--waterfall-start` and `--waterfall-size` place it. */
export const WaterfallBar = defineComponent({
  name: "WaterfallBar",
  setup() {
    const context = inject(TRACE, undefined);
    const row = inject(ROW, undefined);
    return () =>
      h("div", {
        "data-slot": "waterfall-bar",
        style: waterfallTraceBarStyle(row ? context?.spans.value.get(row.value) : undefined, rangeOf(context)),
      });
  },
});

/** The row's expand toggle. A press toggles the span without selecting the row. */
export const WaterfallIndicator = defineComponent({
  name: "WaterfallIndicator",
  setup(_props, { slots }) {
    const context = inject(TRACE, undefined);
    const row = inject(ROW, undefined);
    return () => {
      const expanded = Boolean(row?.value && context?.expanded.value.has(row.value));
      return h(
        "button",
        {
          type: "button",
          "data-slot": "waterfall-indicator",
          "data-expanded": expanded ? "" : undefined,
          "aria-expanded": expanded ? "true" : "false",
          onClick: (event: MouseEvent) => {
            event.stopPropagation();
            if (row?.value) context?.toggle(row.value);
          },
        },
        slots.default?.(),
      );
    };
  },
});

/** A marker at a moment on the axis, such as a page event. */
export const WaterfallMark = defineComponent({
  name: "WaterfallMark",
  props: { time: { type: Number, required: false } },
  setup(props, { slots }) {
    const context = inject(TRACE, undefined);
    return () => {
      const offset = props.time === undefined ? undefined : `${waterfallTraceOffset(props.time, rangeOf(context))}%`;
      return h(
        "div",
        { "data-slot": "waterfall-mark", ...(offset === undefined ? {} : { style: { "--waterfall-mark": offset, left: offset } }) },
        slots.default?.(),
      );
    };
  },
});
