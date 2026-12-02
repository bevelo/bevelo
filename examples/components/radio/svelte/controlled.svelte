<!--
  The Svelte port of components/radio/react/controlled.tsx (radio-controlled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Button, Radio } from "@bevelo/svelte";

  let value = $state("free");

  const plans = [
    { value: "free", label: "Free" },
    { value: "standard", label: "Standard" },
    { value: "pro", label: "Pro" },
  ];

  function changed(next: string): void {
    value = next;
  }
</script>

<div class="stack">
  <Radio label="Plan" {value} items={plans} onChange={changed} />
  <div class="row">
    <Button label="Clear selection" onClick={() => (value = "")} />
  </div>
  <p data-log>{value === "" ? "nothing selected" : "selected: " + value}</p>
</div>
