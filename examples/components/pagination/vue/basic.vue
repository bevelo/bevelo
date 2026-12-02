<!--
  The Vue version of components/pagination/react/basic.tsx (pagination-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Pagination } from "@bevelo/vue";

  const page = ref(3);
</script>

<template>
  <div class="stack">
    <Pagination v-model="page" :page-count="8" />
    <p data-log>page: {{ page }}</p>
  </div>
</template>
