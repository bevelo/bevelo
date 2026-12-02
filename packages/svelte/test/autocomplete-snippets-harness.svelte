<script lang="ts">
  import Autocomplete from "../src/autocomplete.svelte";
  import type { AutocompleteProps } from "../src/autocomplete.svelte";

  let { open = $bindable(), ...props }: AutocompleteProps = $props();
</script>

<Autocomplete bind:open {...props}>
  {#snippet item(_option, state)}<span data-test-row data-active={state.active ? "" : undefined}>{#each state.segments as segment, index (index)}{#if segment.match}<mark>{segment.text}</mark>{:else}{segment.text}{/if}{/each}:{state.index}</span>{/snippet}
  {#snippet statusText(state)}{state.loading ? "Searching" : state.count + " for " + state.query + " (" + state.status + ")"}{/snippet}
  {#snippet emptyText(state)}No match for {state.query}{/snippet}
</Autocomplete>
<output>{String(open)}</output>
