<script lang="ts">
  import type { Dnd } from "@bevelo/dnd/dom";
  import { useDropZone } from "../../../../../packages/svelte/src/dnd.svelte.ts";
  import Card from "./Card.svelte";

  let {
    dnd,
    id,
    cards,
    selected,
    toggle,
  }: { dnd: Dnd<"move" | "copy">; id: string; cards: readonly string[]; selected: ReadonlySet<string>; toggle: (id: string) => void } = $props();

  // svelte-ignore state_referenced_locally
  const zone = useDropZone(dnd, () => ({ id, items: cards }));
</script>

<ul {@attach zone.attach} data-zone={id} data-operation={zone.operation ?? undefined} class="e2e-zone e2e-column" aria-label={id}>
  {#each cards as card (card)}
    <Card {dnd} id={card} selected={selected.has(card)} {toggle} />
  {/each}
</ul>
