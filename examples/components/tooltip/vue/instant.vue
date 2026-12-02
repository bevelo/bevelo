<!--
  The Vue version of components/tooltip/react/instant.tsx (tooltip-instant): the same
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
      @pointerenter="open = true"
      @pointerleave="open = false"
      @focus="open = true"
      @blur="open = false"
    >
      Formatting help
    </button>
    <Tooltip
      label="F2 opens the formatting panel"
      placement="right"
      :delay-duration="0"
      :close-delay="0"
      v-model:open="open"
      :anchor="anchor"
    />
  </div>
</template>
