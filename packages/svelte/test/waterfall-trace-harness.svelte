<script lang="ts">
  import type { WaterfallData } from "@bevelo/core";
  import Waterfall, { visibleWaterfallRows } from "../src/waterfall.svelte";
  import WaterfallAxis from "../src/waterfall-axis.svelte";
  import WaterfallBar from "../src/waterfall-bar.svelte";
  import WaterfallCell from "../src/waterfall-cell.svelte";
  import WaterfallColumnHeader from "../src/waterfall-column-header.svelte";
  import WaterfallHeaderRow from "../src/waterfall-header-row.svelte";
  import WaterfallIndicator from "../src/waterfall-indicator.svelte";
  import WaterfallMark from "../src/waterfall-mark.svelte";
  import WaterfallRow from "../src/waterfall-row.svelte";
  import WaterfallRowHeader from "../src/waterfall-row-header.svelte";
  import WaterfallTick from "../src/waterfall-tick.svelte";

  let {
    items,
    range,
    onChange,
    onExpandedChange,
    controlled = true,
  }: {
    items: WaterfallData;
    range?: readonly [number, number] | undefined;
    onChange?: (value: string) => void;
    onExpandedChange?: (next: string[]) => void;
    controlled?: boolean;
  } = $props();

  let expanded = $state<string[]>(["root"]);
  let value = $state<string | null>(null);
  let waterfall = $state<ReturnType<typeof Waterfall>>();

  export function api() {
    return waterfall!.api();
  }
</script>

{#if controlled}
  <Waterfall bind:this={waterfall} aria-label="Trace" {items} {range} bind:expanded bind:value {onChange} {onExpandedChange}>
    <WaterfallHeaderRow>
      <WaterfallColumnHeader>Span</WaterfallColumnHeader>
      <WaterfallColumnHeader aria-label="Timeline">
        <WaterfallAxis maxTicks={3}>
          {#snippet children({ ticks })}
            {#each ticks as tick (tick.time)}<WaterfallTick time={tick.time}>{tick.label}</WaterfallTick>{/each}
          {/snippet}
        </WaterfallAxis>
        <WaterfallMark time={200}>Loaded</WaterfallMark>
      </WaterfallColumnHeader>
    </WaterfallHeaderRow>
    {#each visibleWaterfallRows(items, expanded) as row (row.item.value)}
      <WaterfallRow value={row.item.value}>
        <WaterfallRowHeader>
          {#if row.item.children}<WaterfallIndicator>&gt;</WaterfallIndicator>{/if}
          {row.item.label}
        </WaterfallRowHeader>
        <WaterfallCell>cell</WaterfallCell>
        <WaterfallBar />
      </WaterfallRow>
    {/each}
  </Waterfall>
{:else}
  <Waterfall {items} defaultExpanded={["root"]} defaultValue="a" {onChange} {onExpandedChange}>
    <WaterfallRow value="root"><WaterfallIndicator /></WaterfallRow>
    <WaterfallRow value="a" />
  </Waterfall>
{/if}
