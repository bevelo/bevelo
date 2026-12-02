<!--
  The Vue version of components/radio/react/controlled.tsx (radio-controlled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Button, Radio } from "@bevelo/vue";

  const value = ref("free");
  const plans = [
    { value: "free", label: "Free" },
    { value: "standard", label: "Standard" },
    { value: "pro", label: "Pro" },
  ];

  function clear(): void {
    value.value = "";
  }
</script>

<template>
  <div class="stack">
    <Radio label="Plan" v-model="value" :items="plans" />
    <div class="row">
      <Button label="Clear selection" @click="clear" />
    </div>
    <p data-log>{{ value === "" ? "nothing selected" : "selected: " + value }}</p>
  </div>
</template>
