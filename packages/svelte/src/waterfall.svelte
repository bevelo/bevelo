<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type {
    Child,
    PrimitiveWaterfallApi,
    PrimitiveWaterfallOptions,
    WaterfallDataItem,
    WaterfallItem,
    WaterfallPlacement,
  } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";
  import { waterfallTraceRows } from "@bevelo/core";

  /** The rows an expansion shows, or a scroll window's slice of a flat row list. */
  export const visibleWaterfallRows = waterfallTraceRows;

  /** One placed item, as the `item` snippet receives it. */
  export interface WaterfallItemState extends WaterfallPlacement {
    /** The item's position in `items`. */
    readonly position: number;
  }

  /** The waterfall's api: the placement channel, plus expanding every trace branch or none. */
  export type WaterfallApi = PrimitiveWaterfallApi & {
    expandAll(): void;
    collapseAll(): void;
  };

  /**
   * Props for `Waterfall`. `expanded` and `value` are bindable. Bind the
   * instance with `bind:this` and call `api()` for its api.
   */
  export interface WaterfallProps
    extends PrimitiveProps<
      PrimitiveWaterfallOptions,
      {
        /** The items to place: masonry items with their heights, or a trace's spans. */
        items?: readonly (WaterfallItem | WaterfallDataItem)[] | undefined;
        /** Renders an item's content from its placement; wins over `children`. */
        item?: Snippet<[WaterfallItemState]> | undefined;
        /** One description per item, in `items` order; or, as a snippet, a trace's compound rows. */
        children?: readonly Child[] | Snippet | undefined;
        /** Visible time window `[start, end]` in trace mode. */
        range?: readonly [number, number] | undefined;
        /** The expanded span values. */
        expanded?: readonly string[] | undefined;
        /** What is expanded when the host neither binds nor passes `expanded`. */
        defaultExpanded?: readonly string[] | undefined;
        /** Reports the next expanded values. */
        onExpandedChange?: ((expanded: string[]) => void) | undefined;
        /** The selected span value. */
        value?: string | null | undefined;
        /** What is selected when the host neither binds nor passes `value`. */
        defaultValue?: string | null | undefined;
        /** Reports the span a press selected. */
        onChange?: ((value: string) => void) | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Waterfall` on the headless path: the primitive owns
  // the placement machine; the channel probe measures the container; Svelte
  // owns the items. Item content is the host's `item` snippet or its
  // `children` descriptions, one per item.
  //
  // Span data (items with a start, a duration or a value), or a children
  // snippet with no items to place, renders the trace instead: a treegrid whose
  // rows the host composes from the compound parts, which read the range and
  // the expanded and selected spans from context.
  import {
    isWaterfallTrace,
    toggleWaterfallTraceExpanded,
    waterfallPrimitive,
    waterfallTraceBranches,
    waterfallTraceIndex,
    waterfallTraceRange,
  } from "@bevelo/core";
  import type { WaterfallData } from "@bevelo/core";
  import { usePrimitive, partProps, bindPartAction, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";
  import { setWaterfallTrace } from "./waterfall-trace.js";

  let {
    item,
    children,
    range,
    expanded = $bindable(),
    defaultExpanded,
    onExpandedChange,
    value = $bindable(),
    defaultValue,
    onChange,
    ...rest
  }: WaterfallProps = $props();

  const trace = $derived(isWaterfallTrace(rest.items, typeof children === "function"));
  const split = $derived(splitOptions(waterfallPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(
    waterfallPrimitive,
    () => ({ ...split.options, items: trace ? [] : ((rest.items ?? []) as readonly WaterfallItem[]) }),
    _uid,
  );

  const root = $derived(handle.part("root"));
  const spacer = $derived(handle.part("spacer"));
  const placements = $derived.by(() => {
    handle.revision;
    return handle.api.placements();
  });
  const descriptions = $derived(typeof children === "function" ? undefined : children);

  const spanItems = $derived((trace ? (rest.items ?? []) : []) as WaterfallData);
  const spans = $derived(waterfallTraceIndex(spanItems));
  const expandedList = $derived(expanded ?? defaultExpanded ?? []);

  function setExpanded(next: string[]): void {
    expanded = next;
    onExpandedChange?.(next);
  }

  setWaterfallTrace({
    get range() {
      return waterfallTraceRange(spans.values(), range);
    },
    get spans() {
      return spans;
    },
    get expanded() {
      return new Set(expandedList);
    },
    get value() {
      return (value === undefined ? defaultValue : value) ?? undefined;
    },
    toggle: (key) => setExpanded(toggleWaterfallTraceExpanded(expandedList, key)),
    select: (key) => {
      value = key;
      onChange?.(key);
    },
  });

  /** The api: the placement channel, plus `expandAll` and `collapseAll` for a trace. */
  export function api(): WaterfallApi {
    const placement = handle.api as PrimitiveWaterfallApi;
    return {
      attach: (channel) => placement.attach(channel),
      visibleIds: () => placement.visibleIds(),
      placements: () => placement.placements(),
      onScroll: () => placement.onScroll(),
      sync: () => placement.sync(),
      expandAll: () => {
        if (trace) setExpanded(waterfallTraceBranches(spanItems));
      },
      collapseAll: () => {
        if (trace) setExpanded([]);
      },
    };
  }
</script>

{#if trace}
  <div role="treegrid" data-slot="waterfall" aria-label={rest.label || undefined} {...split.attrs}>
    {#if typeof children === "function"}{@render children()}{/if}
  </div>
{:else if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#each placements as placement, position (placement.id)}
      {@const itemPart = handle.part("item", { index: position })}
      {@const content = descriptions?.[position]}
      {#if itemPart}<svelte:element this={itemPart.tag} {...partProps(itemPart)}>{#if item}{@render item({ ...placement, position })}{:else if content !== undefined}<Describe node={content} />{/if}</svelte:element>{/if}
    {/each}
    {#if spacer}<svelte:element this={spacer.tag} {...partProps(spacer)}></svelte:element>{/if}
  </svelte:element>
{/if}
