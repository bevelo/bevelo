<!--
  The Vue version of components/collapsible/react/controlled.tsx (collapsible-controlled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Collapsible } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const open = ref(false);
  const body: Child[] = ["Region, retry policy and timeout overrides."];

  function flip(): void {
    open.value = !open.value;
  }
</script>

<template>
  <div class="stack">
    <Collapsible
      label="Advanced settings"
      v-model:open="open"
      :children="body"
    />
    <p class="muted" data-log>open: {{ open }}</p>
    <button type="button" @click="flip">Toggle from the host</button>
  </div>
</template>
