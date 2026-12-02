<script lang="ts">
  import type { ListboxOption } from "@bevelo/core";
  import Select from "../src/select.svelte";
  import { useAsyncOptions } from "../src/async-options.svelte.js";
  import type { AsyncOptionsContext } from "../src/async-options.svelte.js";

  let {
    load,
  }: {
    load: (query: string, context: AsyncOptionsContext) => Promise<{ items: ListboxOption[]; hasMore?: boolean }>;
  } = $props();
  const results = useAsyncOptions(load, { immediate: true });
</script>

<Select label="Country" searchable options={results.items} status={results.status} onQueryChange={results.setQuery}>
  {#snippet statusText(state)}{state.loading ? "Loading" : state.count + " shown"}{/snippet}
</Select>
