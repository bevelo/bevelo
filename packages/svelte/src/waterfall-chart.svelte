<script lang="ts">
  // The Svelte adapter for `WaterfallChart` on the headless path: the primitive
  // owns the expansion machine, the bar math and the axis ticks; the dom probe
  // roves focus over the rows; Svelte owns the grid.
  import { waterfallChartPrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { usePrimitive, partProps, bindPartAction } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  const NO_SPANS: readonly never[] = [];

  let {
    spans = NO_SPANS, expanded = undefined, defaultExpanded = undefined,
    selectedId = undefined, defaultSelectedId = undefined, disabled = undefined,
    label = undefined, emptyLabel = undefined, maxTicks = undefined, format = undefined,
    onselect = undefined, onexpandedchange = undefined,
    onSelect = undefined, onExpandedChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(waterfallChartPrimitive, () => ({
    spans, expanded, defaultExpanded, selectedId, defaultSelectedId, label,
    emptyLabel, maxTicks, format,
    onSelect: onSelect ?? onselect,
    onExpandedChange: onExpandedChange ?? onexpandedchange,
  } as never), _uid);

  const api = handle.api as {
    visibleIds(): readonly string[];
  };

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
    return api.visibleIds();
  });
  const tickCount = $derived.by(() => {
    handle.revision;
    return Number(handle.part("axis")?.state["tickCount"] ?? 0);
  });
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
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
              {#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{String(stateOf("label", address)["label"] ?? "")}</svelte:element>{/if}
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
