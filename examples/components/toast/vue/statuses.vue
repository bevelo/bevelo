<!--
  The Vue version of components/toast/react/statuses.tsx (toast-statuses): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Toast } from "@bevelo/vue";
  import type { ToastMessage } from "@bevelo/core";

  const allStatuses: ToastMessage[] = [
    { id: "info", title: "Sync started", description: "Pulling 1,204 contacts.", status: "info" },
    { id: "success", title: "Contacts synced", description: "1,204 written, none skipped.", status: "success" },
    { id: "warning", title: "Two fields ignored", description: "The CSV has no company column.", status: "warning" },
    { id: "error", title: "Import stopped", description: "Row 508 has an unreadable date.", status: "error" },
  ];
  const messages = ref<ToastMessage[]>(allStatuses);

  function dismissed(id: string): void {
    messages.value = messages.value.filter((message) => message.id !== id);
  }

  function reset(): void {
    messages.value = allStatuses;
  }
</script>

<template>
  <div class="stack">
    <Toast label="Import notifications" :messages="messages" @dismiss="dismissed" />
    <div class="row">
      <button type="button" @click="reset">Show all four again</button>
    </div>
  </div>
</template>
