<!--
  The Vue version of components/hover-card/react/controlled.tsx (hover-card-controlled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { HoverCard } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const trigger = ref<HTMLButtonElement | null>(null);
  const open = ref(false);
  const preview: Child[] = [
    { tag: "strong", children: ["Grace Hopper"] },
    { tag: "p", children: ["Rear admiral, compiler pioneer"] },
    { tag: "p", children: ["Popularised the term debugging after a moth in a relay."] },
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
        Grace Hopper
      </button>
    </div>
    <HoverCard
      v-model:open="open"
      :anchor="anchor"
      label="Grace Hopper"
      :children="preview"
    />
    <p class="muted" data-log>{{ open ? "open (host owns the value)" : "closed (host owns the value)" }}</p>
  </div>
</template>
