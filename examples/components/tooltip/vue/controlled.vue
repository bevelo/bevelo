<!--
  The Vue version of components/tooltip/react/controlled.tsx (tooltip-controlled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Tooltip } from "@bevelo/vue";

  const trigger = ref<HTMLButtonElement | null>(null);
  const open = ref(false);

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }
</script>

<template>
  <div class="row">
    <button
      ref="trigger"
      type="button"
      aria-describedby="tooltip-controlled"
      @pointerenter="open = true"
      @pointerleave="open = false"
      @focus="open = true"
      @blur="open = false"
    >
      Autosave
    </button>
    <Tooltip
      id="tooltip-controlled"
      label="Autosave keeps a copy every 30 seconds"
      v-model:open="open"
      :anchor="anchor"
    />
    <div class="row">
      <button type="button" @click="open = true">Open from the host</button>
      <button type="button" @click="open = false">Close from the host</button>
      <p class="muted" data-log>open: {{ open }}</p>
    </div>
  </div>
</template>
