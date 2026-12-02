<!--
  The Svelte port of components/accordion/react/controlled.tsx (accordion-controlled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Accordion } from "@bevelo/svelte";

  let open = $state<string[]>(["returns"]);

  const items = [
    { value: "shipping", label: "Shipping", content: ["Orders leave the warehouse within two working days."] },
    { value: "returns", label: "Returns", content: ["Anything unopened can come back within 30 days."] },
    { value: "support", label: "Support", content: ["Messages are answered within one working day."] },
  ];
</script>

<div class="stack">
  <Accordion id="accordion-controlled" bind:value={open} {items} />
  <div class="row">
    <button type="button" onclick={() => (open = [])}>Close all</button>
    <p data-log>open: {open.length === 0 ? "none" : open.join(", ")}</p>
  </div>
</div>
