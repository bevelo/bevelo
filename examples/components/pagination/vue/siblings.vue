<!--
  The Vue version of components/pagination/react/siblings.tsx (pagination-siblings): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Pagination } from "@bevelo/vue";

  const narrow = ref(15);
  const wide = ref(15);
</script>

<template>
  <div class="stack">
    <Pagination v-model="narrow" :page-count="30" :sibling-count="0" />
    <Pagination v-model="wide" :page-count="30" :sibling-count="2" />
  </div>
</template>
