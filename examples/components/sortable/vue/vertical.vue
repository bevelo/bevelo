<!--
  The Vue version of components/sortable/react/vertical.tsx (sortable-vertical): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Sortable } from "@bevelo/vue";

  interface Row {
    id: string;
    label: string;
  }

  const initial: Row[] = [
    { id: "design", label: "Design the empty state" },
    { id: "copy", label: "Write the release note" },
    { id: "ship", label: "Ship the release" },
  ];
  const rows = ref<Row[]>(initial);
  const log = ref("initial order");

  function inOrder(items: Row[], ids: string[]): Row[] {
    const byId = new Map(items.map((item) => [item.id, item]));
    const next: Row[] = [];
    for (const id of ids) {
      const item = byId.get(id);
      if (item !== undefined) {
        next.push(item);
      }
    }
    return next;
  }

  function reordered(ids: string[]): void {
    rows.value = inOrder(rows.value, ids);
    log.value = ids.join(" → ");
  }
</script>

<template>
  <div class="stack">
    <Sortable label="Tasks" :items="rows" @reorder="reordered" />
    <p data-log>{{ log }}</p>
  </div>
</template>
