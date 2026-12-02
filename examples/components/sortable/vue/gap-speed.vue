<!--
  The Vue version of components/sortable/react/gap-speed.tsx (sortable-gap-speed): the same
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
  const instant = ref(false);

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
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button type="button" @click="instant = !instant">
        {{ instant ? "Animate the gaps" : "Make the gaps instant" }}
      </button>
      <span class="muted">{{ instant ? "animateGaps: false" : "gapDurationMs: 400" }}</span>
    </div>
    <Sortable
      label="Rows with configurable gaps"
      :items="rows"
      :animate-gaps="!instant"
      :gap-duration-ms="400"
      @reorder="reordered"
    />
  </div>
</template>
