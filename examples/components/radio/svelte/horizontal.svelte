<!--
  The Svelte port of components/radio/react/horizontal.tsx (radio-horizontal): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Radio } from "@bevelo/svelte";

  let value = $state("m");

  const sizes = [
    { value: "s", label: "Small" },
    { value: "m", label: "Medium" },
    { value: "l", label: "Large" },
    { value: "xl", label: "Extra large" },
  ];

  function changed(next: string): void {
    value = next;
  }
</script>

<div class="stack">
  <Radio
    label="T-shirt size"
    orientation="horizontal"
    {value}
    items={sizes}
    onChange={changed}
  />
  <p data-log>selected: {value}</p>
</div>
