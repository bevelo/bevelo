<!--
  The Svelte port of components/waterfall/react/trace.tsx (waterfall-trace): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import {
    visibleWaterfallRows,
    Waterfall,
    WaterfallAxis,
    WaterfallBar,
    WaterfallColumnHeader,
    WaterfallHeaderRow,
    WaterfallIndicator,
    WaterfallRow,
    WaterfallRowHeader,
  } from "@bevelo/svelte";
  import type { WaterfallData } from "@bevelo/svelte";

  const trace: WaterfallData = [
    {
      value: "checkout",
      label: "POST /checkout",
      start: 0,
      duration: 920,
      children: [
        { value: "auth", label: "auth.verify", start: 12, duration: 64 },
        {
          value: "cart",
          label: "cart.load",
          start: 80,
          duration: 310,
          children: [
            { value: "cart-db", label: "db.query carts", start: 96, duration: 140 },
            { value: "prices", label: "pricing.quote", start: 240, duration: 136 },
          ],
        },
        {
          value: "payment",
          label: "payments.charge",
          start: 400,
          duration: 470,
          children: [
            { value: "fraud", label: "fraud.score", start: 410, duration: 120 },
            { value: "gateway", label: "gateway.capture", start: 540, duration: 310 },
          ],
        },
        { value: "email", label: "email.enqueue", start: 880, duration: 30 },
      ],
    },
  ];

  let spans = $state<ReturnType<typeof Waterfall>>();
  let expanded = $state<string[]>(["checkout"]);
  let value = $state<string | null>(null);
  let log = $state("");
  const rows = $derived(visibleWaterfallRows(trace, expanded));
</script>

<div data-slot="stack">
  <div data-slot="controls">
    <button type="button" onclick={() => spans?.api().expandAll()}>Expand All</button>
    <button type="button" onclick={() => spans?.api().collapseAll()}>Collapse All</button>
  </div>
  <Waterfall
    bind:this={spans}
    aria-label="Checkout trace"
    items={trace}
    bind:expanded
    bind:value
    onChange={(next) => (log = `Selected ${next}`)}
  >
    <WaterfallHeaderRow>
      <WaterfallColumnHeader>Span</WaterfallColumnHeader>
      <WaterfallColumnHeader aria-label="Timeline">
        <WaterfallAxis />
      </WaterfallColumnHeader>
    </WaterfallHeaderRow>
    {#each rows as { item } (item.value)}
      <WaterfallRow value={item.value}>
        <WaterfallRowHeader>
          {#if item.children}<WaterfallIndicator><span aria-hidden="true">›</span></WaterfallIndicator>{/if}
          {item.label}
        </WaterfallRowHeader>
        <WaterfallBar />
      </WaterfallRow>
    {/each}
  </Waterfall>
  {#if log}<p class="muted" data-log>{log}</p>{/if}
</div>
