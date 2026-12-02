<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveWaterfallChartApi, PrimitiveWaterfallChartOptions, WaterfallSpan } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One visible row, as the `item` snippet receives it. */
  export interface WaterfallChartRowState {
    readonly id: string;
    readonly label: string;
    readonly level: number;
    readonly branch: boolean;
    readonly expanded: boolean;
    readonly selected: boolean;
    readonly status: WaterfallSpan["status"];
  }

  /**
   * Props for `WaterfallChart`. `selectedId` and `expanded` are bindable. Bind
   * the instance with `bind:this` and call `api()` for the chart's api.
   */
  export interface WaterfallChartProps
    extends PrimitiveProps<
      PrimitiveWaterfallChartOptions,
      {
        /** Renders a row's label content; the span's label when left out. */
        item?: Snippet<[WaterfallChartRowState]> | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `WaterfallChart` on the headless path: the primitive
  // owns the expansion machine, the bar math and the axis ticks; the dom probe
  // roves focus over the rows; Svelte owns the grid.
  import { waterfallChartPrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { usePrimitive, partProps, bindPartAction, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { selectedId = $bindable(), expanded = $bindable(), item, ...rest }: WaterfallChartProps = $props();

  const split = $derived(splitOptions(waterfallChartPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(waterfallChartPrimitive, () => {
    const reportSelect = split.options.onSelect;
    const reportExpanded = split.options.onExpandedChange;
    return {
      ...split.options,
      selectedId,
      expanded,
      onSelect: (id) => {
        selectedId = id;
        reportSelect?.(id);
      },
      onExpandedChange: (ids) => {
        expanded = ids;
        reportExpanded?.(ids);
      },
    };
  }, _uid);

  function stateOf(name: string, address?: { index: number }): Record<string, unknown> {
    return (handle.part(name, address)?.state ?? {}) as Record<string, unknown>;
  }

  const root = $derived(handle.part("root"));
  const headerRow = $derived(handle.part("header-row"));
  const axis = $derived(handle.part("axis"));
  const mark = $derived(handle.part("mark"));
  const empty = $derived(handle.part("empty"));

  const ids = $derived.by(() => {
    handle.revision;
    return handle.api.visibleIds();
  });
  const tickCount = $derived(Number((axis?.state as { tickCount?: unknown } | undefined)?.tickCount ?? 0));

  /** The chart's api: toggle, select, the visible and expanded ids, and the selected id. */
  export function api(): PrimitiveWaterfallChartApi {
    return handle.api;
  }
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#if headerRow}
      {@const labelHeader = handle.part("column-header", { index: 0 })}
      {@const axisHeader = handle.part("column-header", { index: 1 })}
      <svelte:element this={headerRow.tag} {...partProps(headerRow)}>
        {#if labelHeader}<svelte:element this={labelHeader.tag} {...partProps(labelHeader)}>{String(stateOf("column-header", { index: 0 })["label"] ?? "")}</svelte:element>{/if}
        {#if axisHeader}
          <svelte:element this={axisHeader.tag} {...partProps(axisHeader)}>
            {#if axis}
              <svelte:element this={axis.tag} {...partProps(axis)}>
                {#each Array.from({ length: tickCount }, (_, i) => i) as index ("tick:" + index)}
                  {@const tick = handle.part("tick", { index })}
                  {#if tick}<svelte:element this={tick.tag} {...partProps(tick)}>{String(stateOf("tick", { index })["label"] ?? "")}</svelte:element>{/if}
                {/each}
                {#if mark}<svelte:element this={mark.tag} {...partProps(mark)}>{String(stateOf("mark")["label"] ?? "")}</svelte:element>{/if}
              </svelte:element>
            {/if}
          </svelte:element>
        {/if}
      </svelte:element>
    {/if}
    {#each ids as id, index (id)}
      {@const address = { index }}
      {@const row = handle.part("row", address)}
      {@const rowHeaderPart = handle.part("row-header", address)}
      {@const indicator = handle.part("indicator", address)}
      {@const labelPart = handle.part("label", address)}
      {@const cell = handle.part("cell", address)}
      {@const bar = handle.part("bar", address)}
      {@const icon = stateOf("indicator", address)["icon"]}
      {#if row}
        <svelte:element this={row.tag} {...partProps(row)}>
          {#if rowHeaderPart}
            <svelte:element this={rowHeaderPart.tag} {...partProps(rowHeaderPart)}>
              {#if indicator}<svelte:element this={indicator.tag} {...partProps(indicator, { onclick: (event: MouseEvent) => event.stopPropagation() })}>{#if icon !== undefined}<Describe node={icon as Child} />{/if}</svelte:element>{/if}
              {#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{#if item}{@render item(row.state as unknown as WaterfallChartRowState)}{:else}{String(stateOf("label", address)["label"] ?? "")}{/if}</svelte:element>{/if}
            </svelte:element>
          {/if}
          {#if cell}<svelte:element this={cell.tag} {...partProps(cell)}>{String(stateOf("cell", address)["label"] ?? "")}</svelte:element>{/if}
          {#if bar}<svelte:element this={bar.tag} {...partProps(bar)}></svelte:element>{/if}
        </svelte:element>
      {/if}
    {/each}
    {#if empty}
      <svelte:element this={empty.tag} {...partProps(empty)}><span role="status">{String(stateOf("empty")["label"] ?? "")}</span></svelte:element>
    {/if}
  </svelte:element>
{/if}
