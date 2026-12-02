<!--
  The Vue version of components/dialog/react/basic.tsx (dialog-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Dialog } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const open = ref(false);
  const log = ref("nothing has happened yet");
  const body: Child[] = [
    { tag: "p", children: ["A dialog is a real modal: the page behind it is inert."] },
  ];

  function changed(next: boolean, reason: string): void {
    open.value = next;
    log.value = "onOpenChange(" + next + ", " + reason + ")";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button type="button" @click="open = true">Open settings</button>
    </div>
    <Dialog
      :open="open"
      label="Settings"
      description="These changes apply to this document only."
      :children="body"
      @open-change="changed"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
