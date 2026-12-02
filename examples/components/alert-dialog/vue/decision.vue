<!--
  The Vue version of components/alert-dialog/react/decision.tsx (alert-dialog-decision): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { AlertDialog } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const open = ref(false);
  const log = ref("nothing answered yet");
  const body: Child[] = ["This cannot be undone."];

  function changed(next: boolean, reason: string): void {
    open.value = next;
    log.value = "onOpenChange(" + next + ", " + reason + ")";
  }

  function confirmed(): void {
    log.value = "confirmed: the project was deleted";
  }

  function cancelled(): void {
    log.value = "cancelled: nothing changed";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button type="button" @click="open = true">Delete project</button>
    </div>
    <AlertDialog
      :open="open"
      label="Delete project"
      description="The project, its history and its open tasks are removed for everyone."
      confirm-label="Delete"
      cancel-label="Keep"
      :children="body"
      @open-change="changed"
      @confirm="confirmed"
      @cancel="cancelled"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
