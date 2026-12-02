<!--
  The Vue version of components/popover/react/disabled.tsx (popover-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Popover } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const open = ref(false);
  const log = ref("no request yet");
  const trigger = ref<HTMLButtonElement | null>(null);

  const body: Child[] = [
    { tag: "p", children: ["This text is never shown while the panel is disabled."] },
  ];

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }

  function requested(): void {
    open.value = true;
    log.value = "the trigger asked to open";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button ref="trigger" type="button" @click="requested">Open a disabled panel</button>
    </div>
    <Popover
      :open="open"
      disabled
      label="Unavailable"
      :anchor="anchor"
      :children="body"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
