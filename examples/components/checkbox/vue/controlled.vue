<!--
  The Vue version of components/checkbox/react/controlled.tsx (checkbox-controlled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Checkbox } from "@bevelo/vue";

  const accepted = ref(false);
</script>

<template>
  <div class="stack">
    <Checkbox label="I accept the terms" v-model="accepted" />
    <p class="muted" data-log>accepted: {{ accepted }}</p>
  </div>
</template>
