<!--
  The Vue version of components/color-picker/react/basic.tsx (color-picker-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { ColorPicker } from "@bevelo/vue";

  const color = ref("#3b82f6");

  function changed(value: string): void {
    color.value = value;
  }
</script>

<template>
  <div class="stack">
    <ColorPicker label="Accent colour" default-value="#3b82f6" @change="changed" />
    <p class="muted" data-log>reported: {{ color }}</p>
  </div>
</template>
