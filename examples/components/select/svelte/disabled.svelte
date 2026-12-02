<!--
  The Svelte port of components/select/react/disabled.tsx (select-disabled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Select } from "@bevelo/svelte";

  const sizes = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];
</script>

<Select label="Size" options={sizes} defaultValue="large" disabled />
