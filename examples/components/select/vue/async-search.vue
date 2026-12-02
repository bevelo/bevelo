<!--
  The Vue version of components/select/react/async-search.tsx (select-async-search): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Select } from "@bevelo/vue";
  import { useAsyncOptions } from "@bevelo/vue/async-options";

  const countryList = [
    { value: "ar", label: "Argentina" },
    { value: "au", label: "Australia" },
    { value: "at", label: "Austria" },
    { value: "be", label: "Belgium" },
    { value: "br", label: "Brazil" },
    { value: "ca", label: "Canada" },
    { value: "cl", label: "Chile" },
    { value: "cn", label: "China" },
    { value: "dk", label: "Denmark" },
    { value: "fi", label: "Finland" },
    { value: "fr", label: "France" },
    { value: "de", label: "Germany" },
    { value: "gr", label: "Greece" },
    { value: "in", label: "India" },
    { value: "ie", label: "Ireland" },
    { value: "it", label: "Italy" },
    { value: "jp", label: "Japan" },
    { value: "mx", label: "Mexico" },
    { value: "nl", label: "Netherlands" },
    { value: "no", label: "Norway" },
    { value: "pt", label: "Portugal" },
    { value: "es", label: "Spain" },
    { value: "se", label: "Sweden" },
    { value: "ch", label: "Switzerland" },
  ];

  function searchCountries(query: string, { signal, page }: { signal: AbortSignal; page: number }) {
    return new Promise<{ items: typeof countryList; hasMore: boolean }>((resolve, reject) => {
      const timer = setTimeout(() => {
        const needle = query.trim().toLowerCase();
        const found = countryList.filter((country) => country.label.toLowerCase().includes(needle));
        resolve({ items: found.slice(page * 6, page * 6 + 6), hasMore: found.length > page * 6 + 6 });
      }, 400);
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(signal.reason);
      });
    });
  }

  const results = useAsyncOptions(searchCountries, { immediate: true });
</script>

<template>
  <Select
    label="Country"
    searchable
    placeholder="Select a country"
    :options="results.items"
    :status="results.status"
    @query-change="results.setQuery"
  >
    <template #empty="state">
      {{ state.loading ? "" : `No countries match “${state.query}”.` }}
    </template>
  </Select>
</template>
