<!--
  The Vue version of components/checkbox/react/disabled.tsx (checkbox-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Checkbox } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <Checkbox label="Unavailable option" disabled />
    <Checkbox label="Already agreed" :default-checked="true" disabled />
  </div>
</template>
