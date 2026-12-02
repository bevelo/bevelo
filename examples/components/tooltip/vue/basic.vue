<!--
  The Vue version of components/tooltip/react/basic.tsx (tooltip-basic): the same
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
  <div class="stack">
    <div class="row">
      <button
        ref="trigger"
        type="button"
        aria-describedby="tooltip-save"
        @pointerenter="open = true"
        @pointerleave="open = false"
        @focus="open = true"
        @blur="open = false"
      >
        Save
      </button>
    </div>
    <Tooltip
      id="tooltip-save"
      label="Saves your changes to this document"
      v-model:open="open"
      :anchor="anchor"
    />
    <p class="muted">Hover or focus Save, then press Escape while it is open.</p>
  </div>
</template>
