<script lang="ts">
  import { createAttributePreference, memoryStorage } from "@bevelo/core";
  import { usePreference } from "../src/preferences.svelte.js";

  const preference = createAttributePreference({
    key: "svelte-files-view",
    attribute: "data-view",
    values: ["list", "grid"] as const,
    defaultValue: "list",
    area: memoryStorage(),
  });
  const state = usePreference(preference);
  export function setGrid(): void {
    preference.set("grid");
  }
</script>

<div data-preference-value>{state.current}</div>
