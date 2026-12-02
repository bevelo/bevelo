<script lang="ts">
  import Autocomplete from "../src/autocomplete.svelte";

  let {
    refuse = false,
    options,
    onInput,
  }: { refuse?: boolean; options: readonly string[]; onInput?: (query: string) => void } = $props();
  let query = $state("ap");
</script>

{#if refuse}
  <Autocomplete bind:query={() => "ap", () => {}} {options} {onInput} />
{:else}
  <Autocomplete bind:query {options} {onInput} />
{/if}
<output>{query}</output>
