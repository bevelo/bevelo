<!--
  The Svelte port of components/waterfall/react/zoom.tsx (waterfall-zoom): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import {
    Waterfall,
    WaterfallAxis,
    WaterfallBar,
    WaterfallColumnHeader,
    WaterfallHeaderRow,
    WaterfallIndicator,
    WaterfallRow,
    WaterfallRowHeader,
    WaterfallTick,
  } from "@bevelo/svelte";
  import type { WaterfallData } from "@bevelo/svelte";

  const trace: WaterfallData = [
    {
      value: "render",
      label: "render /dashboard",
      start: 0,
      duration: 1200,
      children: [
        { value: "session", label: "session", start: 20, duration: 80 },
        { value: "metrics", label: "metrics", start: 110, duration: 640 },
        { value: "alerts", label: "alerts", start: 110, duration: 260 },
        { value: "html", label: "stream html", start: 760, duration: 420 },
      ],
    },
  ];

  const spans = [trace[0]!, ...trace[0]!.children!];
  const full: [number, number] = [0, 1200];

  function zoomed([start, end]: [number, number], factor: number): [number, number] {
    const center = (start + end) / 2;
    const half = Math.min(((end - start) * factor) / 2, full[1] / 2);
    const from = Math.min(Math.max(full[0], center - half), full[1] - half * 2);
    return [from, from + half * 2];
  }

  let range = $state<[number, number]>(full);
</script>

<div data-slot="stack">
  <div data-slot="controls">
    <button type="button" onclick={() => (range = zoomed(range, 0.5))}>Zoom In</button>
    <button type="button" onclick={() => (range = zoomed(range, 2))}>Zoom Out</button>
    <button type="button" onclick={() => (range = full)}>Reset</button>
  </div>
  <Waterfall aria-label="Dashboard render" items={trace} {range} defaultExpanded={["render"]} defaultValue="metrics">
    <WaterfallHeaderRow>
      <WaterfallColumnHeader>Span</WaterfallColumnHeader>
      <WaterfallColumnHeader aria-label="Timeline">
        <WaterfallAxis>
          {#snippet children({ ticks })}
            {#each ticks as tick (tick.time)}<WaterfallTick time={tick.time}>{tick.label}</WaterfallTick>{/each}
          {/snippet}
        </WaterfallAxis>
      </WaterfallColumnHeader>
    </WaterfallHeaderRow>
    {#each spans as span (span.value)}
      <WaterfallRow value={span.value}>
        <WaterfallRowHeader>
          {#if span.children}<WaterfallIndicator><span aria-hidden="true">›</span></WaterfallIndicator>{/if}
          {span.label}
        </WaterfallRowHeader>
        <WaterfallBar />
      </WaterfallRow>
    {/each}
  </Waterfall>
</div>
