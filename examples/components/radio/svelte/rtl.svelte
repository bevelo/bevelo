<!--
  The Svelte port of components/radio/react/rtl.tsx (radio-rtl): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Radio } from "@bevelo/svelte";

  let value = $state("standard");

  const plans = [
    { value: "free", label: "Free" },
    { value: "standard", label: "Standard" },
    { value: "pro", label: "Pro" },
  ];

  function changed(next: string): void {
    value = next;
  }
</script>

<div dir="rtl" class="stack">
  <Radio
    label="Plan"
    orientation="horizontal"
    {value}
    items={plans}
    onChange={changed}
  />
  <p data-log>selected: {value}</p>
</div>
