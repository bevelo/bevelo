<!--
  The Svelte port of components/autocomplete/react/recent.tsx (autocomplete-recent): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Autocomplete } from "@bevelo/svelte";

  const recent = ["react hooks", "tailwind grid", "web components", "vue v-model"];
  const topics = [...recent, "react server components", "tailwind colors", "vue router"];
  const recentSearches = [{ type: "group" as const, label: "Recent searches", items: recent }];
</script>

<Autocomplete
  label="Search docs"
  placeholder="Search docs…"
  items={topics}
  emptyItems={recentSearches}
  emptyText="No topics found."
/>
