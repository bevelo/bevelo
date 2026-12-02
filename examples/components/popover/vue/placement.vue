<!--
  The Vue version of components/popover/react/placement.tsx (popover-placement): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Popover } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const open = ref(false);
  const trigger = ref<HTMLButtonElement | null>(null);

  const body: Child[] = [
    {
      tag: "p",
      children: ["Asked for top with a 16px gap; near the top of the page it flips."],
    },
  ];

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button ref="trigger" type="button" @click="open = true">Open upwards</button>
    </div>
    <Popover
      :open="open"
      placement="top"
      :offset="16"
      label="Above the trigger"
      :anchor="anchor"
      :children="body"
      @open-change="(next: boolean) => (open = next)"
    />
  </div>
</template>
