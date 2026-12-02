<!--
  The Vue version of components/file-input/react/disabled.tsx (file-input-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { FileInput } from "@bevelo/vue";

  function chosen(): void {
    // Refused before this can run; kept here so the callback is a real one.
  }
</script>

<template>
  <FileInput label="Read-only receipt" disabled dropzone @change="chosen" />
</template>
