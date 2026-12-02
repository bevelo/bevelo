<!--
  The Vue version of components/popover/react/modal.tsx (popover-modal): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Popover } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const open = ref(false);
  const trigger = ref<HTMLButtonElement | null>(null);

  const body: Child[] = [
    { tag: "p", children: ["One field, one button, and the page behind cannot be reached."] },
    {
      tag: "input",
      attrs: { type: "text", "aria-label": "Project name", placeholder: "Quarterly plan" },
    },
    {
      tag: "button",
      attrs: { type: "button" },
      on: {
        click: () => {
          open.value = false;
        },
      },
      children: ["Save and close"],
    },
  ];

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button ref="trigger" type="button" @click="open = true">Rename project</button>
    </div>
    <Popover
      v-model:open="open"
      modal
      label="Rename project"
      :anchor="anchor"
      :children="body"
    />
  </div>
</template>
