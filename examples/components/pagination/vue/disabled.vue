<!--
  The Vue version of components/pagination/react/disabled.tsx (pagination-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Pagination } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <Pagination :page="3" :page-count="10" disabled />
    <p class="muted">The nav carries aria-disabled and data-disabled.</p>
  </div>
</template>
