<!--
  The Vue version of components/checkbox/react/button-shape.tsx (checkbox-button-shape): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Checkbox } from "@bevelo/vue";

  const pinned = ref(false);
</script>

<template>
  <div class="stack">
    <Checkbox render-as-button label="Pin to top" v-model="pinned" />
    <Checkbox render-as-button label="Unavailable pin" disabled />
    <p class="muted" data-log>pinned: {{ pinned }}</p>
  </div>
</template>
