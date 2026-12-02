<!--
  The Svelte port of components/accordion/react/basic.tsx (accordion-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Accordion } from "@bevelo/svelte";

  const items = [
    { value: "shipping", label: "Shipping", content: ["Orders leave the warehouse within two working days."] },
    { value: "returns", label: "Returns", content: ["Anything unopened can come back within 30 days."] },
    { value: "support", label: "Support", content: ["Messages are answered within one working day."] },
  ];
</script>

<Accordion id="accordion-basic" defaultValue={["shipping"]} {items} />
