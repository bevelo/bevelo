<!--
  The Vue version of components/hover-card/react/focus.tsx (hover-card-focus): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { HoverCard } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const trigger = ref<HTMLButtonElement | null>(null);
  const open = ref(false);
  const log = ref("not shown yet");
  const preview: Child[] = [
    { tag: "strong", children: ["Preview by focus"] },
    { tag: "p", children: ["No focus is moved"] },
    { tag: "p", children: ["Tab away and the card goes with it."] },
  ];

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }

  function changed(next: boolean): void {
    open.value = next;
    log.value = next ? "opened" : "closed";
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
        @focus="open = true"
        @blur="open = false"
      >
        Keyboard-reachable trigger
      </button>
    </div>
    <HoverCard
      :open="open"
      :anchor="anchor"
      :open-delay="0"
      :close-delay="0"
      label="Preview"
      :children="preview"
      @open-change="changed"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
