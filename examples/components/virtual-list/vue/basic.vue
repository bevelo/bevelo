<!--
  The Vue version of components/virtual-list/react/basic.tsx (virtual-list-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { VirtualList } from "@bevelo/vue";

  function row(index: number): string[] {
    return ["Invoice " + (index + 1)];
  }
</script>

<template>
  <div class="stack">
    <VirtualList
      label="Invoices"
      :count="1000"
      :item-size="28"
      :height="200"
      :render-row="row"
    />
    <p class="muted" data-log>
      rendered window: measured through the instance api, which no adapter exposes
    </p>
  </div>
</template>
