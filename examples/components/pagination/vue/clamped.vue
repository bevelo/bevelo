<!--
  The Vue version of components/pagination/react/clamped.tsx (pagination-clamped): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Pagination } from "@bevelo/vue";

  const page = ref(999);
</script>

<template>
  <div class="stack">
    <Pagination v-model="page" :page-count="5" />
    <p data-log>page held by the host: {{ page }}</p>
  </div>
</template>
