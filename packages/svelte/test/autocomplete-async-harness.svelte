<script lang="ts">
  import Autocomplete from "../src/autocomplete.svelte";
  import { useAsyncOptions } from "../src/async-options.svelte.js";
  import type { AsyncOptionsContext } from "../src/async-options.svelte.js";

  let { load }: { load: (query: string, context: AsyncOptionsContext) => Promise<string[]> } = $props();
  const results = useAsyncOptions(load, { debounce: 200 });
</script>

<Autocomplete label="City" items={results.items} filter={() => true} status={results.status} onInput={results.setQuery}>
  {#snippet statusText(state)}{state.loading ? "Searching" : state.count + " cities"}{/snippet}
</Autocomplete>
