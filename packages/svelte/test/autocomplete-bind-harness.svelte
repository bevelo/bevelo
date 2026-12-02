<script lang="ts">
  import Autocomplete from "../src/autocomplete.svelte";

  let {
    refuse = false,
    options,
    onQueryChange,
  }: { refuse?: boolean; options: readonly string[]; onQueryChange?: (query: string) => void } = $props();
  let query = $state("ap");
</script>

{#if refuse}
  <Autocomplete bind:query={() => "ap", () => {}} {options} {onQueryChange} />
{:else}
  <Autocomplete bind:query {options} {onQueryChange} />
{/if}
<output>{query}</output>
