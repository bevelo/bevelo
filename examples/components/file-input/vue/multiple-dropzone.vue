<!--
  The Vue version of components/file-input/react/multiple-dropzone.tsx (file-input-multiple-dropzone): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { FileInput } from "@bevelo/vue";

  const log = ref("no files chosen");

  function chosen(files: File[]): void {
    log.value = files.length === 0 ? "no files chosen" : files.map((file) => file.name).join(", ");
  }
</script>

<template>
  <div class="stack">
    <FileInput label="Evidence" multiple dropzone @change="chosen" />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
