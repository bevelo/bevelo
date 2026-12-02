<!--
  The Vue version of components/sortable/react/distance.tsx (sortable-distance): the same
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
    { id: "guide", label: "Write the guide" },
    { id: "tokens", label: "Review the tokens" },
    { id: "motion", label: "Tune the motion" },
    { id: "release", label: "Cut the release" },
  ];
  const rows = ref<Row[]>(initial);
  const log = ref("no drag yet");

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
    log.value = "dragged: " + ids.join(" → ");
  }
</script>

<template>
  <div class="stack">
    <Sortable
      label="Links"
      :items="rows"
      :activation-distance="24"
      @reorder="reordered"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
