<!--
  The Vue version of components/select/react/controller.tsx (select-controller): the same
  props and visible behaviour, using @bevelo/vue. The component's exposed `api`
  is the controller.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Select } from "@bevelo/vue";
  import type { SelectApi } from "@bevelo/vue";

  const statuses = [
    { value: "backlog", label: "Backlog" },
    { value: "todo", label: "Todo" },
    { value: "in-progress", label: "In Progress" },
    { value: "done", label: "Done" },
  ];

  const status = ref<{ api: SelectApi } | null>(null);
  const log = ref("");

  function openAndWait(): void {
    status.value?.api.open();
    log.value = `Opened, with ${String(status.value?.api.getValue() ?? "nothing")}`;
  }
</script>

<template>
  <div data-slot="stack">
    <div data-slot="controls">
      <button type="button" @click="openAndWait">Open and Wait</button>
      <button type="button" @click="status?.api.setValue('done')">Mark Done</button>
      <button type="button" @click="status?.api.clear()">Clear</button>
      <button type="button" @click="status?.api.focus()">Focus</button>
    </div>
    <Select ref="status" label="Status" :options="statuses" placeholder="Select a status" />
    <p data-log>{{ log }}</p>
  </div>
</template>
