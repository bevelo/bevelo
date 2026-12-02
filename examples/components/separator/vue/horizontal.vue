<!--
  The Vue version of components/separator/react/horizontal.tsx (separator-horizontal): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Separator } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <p>Above the line: the first block of content.</p>
    <Separator label="Section break" />
    <p>Below the line: the next block of content.</p>
  </div>
</template>
