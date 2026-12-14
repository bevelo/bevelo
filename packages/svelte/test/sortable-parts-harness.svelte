<script lang="ts">
  import { sortableStrictPrimitive } from "@bevelo/core/primitives/sortable-strict";
  import PartsRoot from "../src/parts-root.svelte";
  import PartsPart from "../src/parts-part.svelte";

  let { items, onSortChange }: { items: readonly string[]; onSortChange?: (ids: string[]) => void } = $props();
</script>

<PartsRoot factory={sortableStrictPrimitive} as="ul" {items} label="Sections" id="sections" handleOnly={true} {onSortChange}>
  <PartsPart factory={sortableStrictPrimitive} name="instructions">
    {#snippet children(state)}{state["text"]}{/snippet}
  </PartsPart>
  <PartsPart factory={sortableStrictPrimitive} name="announcer" />
  {#each items as id (id)}
    <PartsPart factory={sortableStrictPrimitive} name="item" as="li" itemId={id}>
      <PartsPart factory={sortableStrictPrimitive} name="handle" itemId={id}>Grip</PartsPart>
      Row {id}
    </PartsPart>
  {/each}
</PartsRoot>
