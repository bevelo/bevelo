<!--
  The Vue version of components/accordion/react/multiple.tsx (accordion-multiple): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Accordion } from "@bevelo/vue";

  const items = [
    { value: "shipping", label: "Shipping", content: ["Orders leave the warehouse within two working days."] },
    { value: "returns", label: "Returns", content: ["Anything unopened can come back within 30 days."] },
    { value: "support", label: "Support", content: ["Messages are answered within one working day."] },
  ];
</script>

<template>
  <Accordion
    id="accordion-multiple"
    type="multiple"
    :default-value="['shipping', 'returns']"
    :items="items"
  />
</template>
