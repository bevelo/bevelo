<!--
  The Vue version of components/accordion/react/controlled.tsx (accordion-controlled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Accordion } from "@bevelo/vue";

  const open = ref<string[]>(["returns"]);
  const items = [
    { value: "shipping", label: "Shipping", content: ["Orders leave the warehouse within two working days."] },
    { value: "returns", label: "Returns", content: ["Anything unopened can come back within 30 days."] },
    { value: "support", label: "Support", content: ["Messages are answered within one working day."] },
  ];
</script>

<template>
  <div class="stack">
    <Accordion
      id="accordion-controlled"
      v-model="open"
      :items="items"
    />
    <div class="row">
      <button type="button" @click="open = []">Close all</button>
      <p data-log>open: {{ open.length === 0 ? "none" : open.join(", ") }}</p>
    </div>
  </div>
</template>
