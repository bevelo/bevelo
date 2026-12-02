<!--
  The Svelte port of components/autocomplete/react/async.tsx (autocomplete-async): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Autocomplete, useAsyncOptions } from "@bevelo/svelte";

  const cities = [
    "Amsterdam",
    "Athens",
    "Barcelona",
    "Berlin",
    "Boston",
    "Brussels",
    "Buenos Aires",
    "Cairo",
    "Chicago",
    "Copenhagen",
    "Dublin",
    "Lisbon",
    "London",
    "Los Angeles",
    "Madrid",
    "Paris",
    "Prague",
    "Rome",
    "Seoul",
    "Tokyo",
  ];

  function searchCities(query: string, { signal }: { signal: AbortSignal }) {
    return new Promise<string[]>((resolve, reject) => {
      const timer = setTimeout(() => {
        const needle = query.trim().toLowerCase();
        resolve(cities.filter((city) => city.toLowerCase().startsWith(needle)));
      }, 300);
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      });
    });
  }

  const results = useAsyncOptions(searchCities, { debounce: 200 });
</script>

<Autocomplete
  label="City"
  showLabel
  placeholder="e.g. Paris"
  items={results.items}
  filter={() => true}
  status={results.status}
  onInput={results.setQuery}
>
  {#snippet statusText(state)}{state.loading ? "Searching…" : state.count ? `${state.count} ${state.count === 1 ? "city" : "cities"}` : ""}{/snippet}
  {#snippet emptyText(state)}{state.empty && !state.loading ? `No cities start with “${state.query}”.` : ""}{/snippet}
</Autocomplete>
