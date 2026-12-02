<!--
  The Vue version of components/hover-card/react/placement.tsx (hover-card-placement): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { HoverCard } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const trigger = ref<HTMLButtonElement | null>(null);
  const open = ref(false);
  const preview: Child[] = [
    { tag: "strong", children: ["Prefers top"] },
    { tag: "p", children: ['placement="top"'] },
    { tag: "p", children: ["It flips to the bottom when there is not enough room above."] },
  ];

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
        @pointerenter="open = true"
        @pointerleave="open = false"
      >
        Placed above
      </button>
    </div>
    <HoverCard
      v-model:open="open"
      :anchor="anchor"
      placement="top"
      label="Placed above"
      :children="preview"
    />
  </div>
</template>
