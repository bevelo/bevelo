<!--
  The Svelte port of components/radio/react/basic.tsx (radio-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Radio } from "@bevelo/svelte";

  const plans = [
    { value: "free", label: "Free" },
    { value: "standard", label: "Standard" },
    { value: "pro", label: "Pro" },
  ];

  let log = $state("Standard is selected at the start");

  function changed(next: string): void {
    log = "last change: " + next;
  }
</script>

<div class="stack">
  <Radio label="Plan" defaultValue="standard" items={plans} onChange={changed} />
  <p data-log>{log}</p>
</div>
