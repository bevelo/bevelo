<!--
  The Vue version of components/file-input/react/constraints.tsx (file-input-constraints): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { FileInput } from "@bevelo/vue";
  import { formatFileSize } from "@bevelo/core";

  const log = ref("nothing chosen yet");

  function describe(files: readonly File[]): string {
    return files.length === 0
      ? "nothing chosen yet"
      : files.map((file) => file.name + " (" + formatFileSize(file.size) + ")").join(", ");
  }

  function chosen(files: File[]): void {
    log.value = describe(files);
  }

  function rejected(items: readonly { file: File; reasons: readonly string[] }[]): void {
    log.value = items
      .map((item) => item.file.name + " refused (" + formatFileSize(item.file.size) + "): " + item.reasons.join(", "))
      .join("; ");
  }
</script>

<template>
  <div class="stack">
    <FileInput
      label="Screenshot"
      accept=".png,.jpg,.jpeg,image/webp"
      :max-size="150000"
      @change="chosen"
      @reject="rejected"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
