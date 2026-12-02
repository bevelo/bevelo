<!--
  The Vue version of components/autocomplete/react/async.tsx (autocomplete-async): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Autocomplete } from "@bevelo/vue";
  import { useAsyncOptions } from "@bevelo/vue/async-options";

  const cities = [
    "Amsterdam", "Athens", "Barcelona", "Berlin", "Boston", "Brussels", "Buenos Aires", "Cairo", "Chicago",
    "Copenhagen", "Dublin", "Lisbon", "London", "Los Angeles", "Madrid", "Paris", "Prague", "Rome", "Seoul", "Tokyo",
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
  const showAll = (): boolean => true;
</script>

<template>
  <Autocomplete
    label="City"
    show-label
    :items="results.items"
    :filter="showAll"
    :status="results.status"
    @input="results.setQuery"
  >
    <template #status="state">
      {{ state.loading ? "Searching…" : state.count ? `${state.count} ${state.count === 1 ? "city" : "cities"}` : "" }}
    </template>
    <template #empty="state">No cities start with “{{ state.query }}”.</template>
  </Autocomplete>
</template>
