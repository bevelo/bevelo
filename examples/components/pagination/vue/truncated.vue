<!--
  The Vue version of components/pagination/react/truncated.tsx (pagination-truncated): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Pagination } from "@bevelo/vue";

  const page = ref(12);
</script>

<template>
  <div class="stack">
    <Pagination v-model="page" :page-count="24" />
    <p class="muted">
      siblingCount defaults to 1; the range is a pure function of page, pageCount and
      siblingCount.
    </p>
  </div>
</template>
