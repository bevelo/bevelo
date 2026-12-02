<!--
  The Vue version of components/file-input/react/basic.tsx (file-input-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { FileInput } from "@bevelo/vue";

  const log = ref("no files chosen");

  function chosen(files: File[]): void {
    log.value = files.length === 0 ? "no files chosen" : files.map((file) => file.name).join(", ");
  }

  function rejected(file: File, reason: string): void {
    log.value = file.name + " refused: " + reason;
  }
</script>

<template>
  <div class="stack">
    <FileInput label="Attachment" @change="chosen" @reject="rejected" />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
