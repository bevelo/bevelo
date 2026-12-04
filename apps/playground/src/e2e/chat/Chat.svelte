<script lang="ts">
  import { useVirtualizer } from "../../../../../packages/svelte/src/virtual.svelte.ts";
  import { appended, CHAT_INITIAL, grown, older, type Message } from "../shared";

  let scroller = $state<HTMLElement | null>(null);
  let messages = $state.raw<readonly Message[]>(CHAT_INITIAL);
  const list = useVirtualizer(() => ({
    scroller: () => scroller,
    count: messages.length,
    key: (index: number) => messages[index]?.id ?? String(index),
    estimate: 48,
    anchor: "end" as const,
  }));
</script>

<div>
  <button type="button" data-action="older" onclick={() => (messages = older(messages))}>Load older</button>
  <button type="button" data-action="append" onclick={() => (messages = appended(messages))}>Append</button>
  <button type="button" data-action="grow" onclick={() => (messages = grown(messages))}>Grow last</button>
</div>
<div bind:this={scroller} data-scroller="" data-axis-anchor="end" class="e2e-viewport">
  <div class="e2e-spacer" style:height={list.total + "px"}>
    {#each list.items as row (row.key)}
      <div {@attach list.measure} data-key={row.key} class="e2e-message" style:top={row.start + "px"}>{messages[row.index]?.text}</div>
    {/each}
  </div>
</div>
<output data-state-text="">{String(messages.length)}</output>
