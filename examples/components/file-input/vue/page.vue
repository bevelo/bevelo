<!--
  The Vue version of components/file-input/react/page.tsx (file-input-page):
  the composition parts, placed by the host, with its own row markup.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { formatFileSize } from "@bevelo/core";
  import {
    FileInputInputDropzonePart,
    FileInputInputInputPart,
    FileInputInputItemPart,
    FileInputInputItemRemovePart,
    FileInputInputListPart,
    FileInputInputTriggerPart,
    FileInputRootPart,
  } from "@bevelo/vue";

  const files = ref<File[]>([]);

  function changed(next: File[]): void {
    files.value = next;
  }
</script>

<template>
  <FileInputRootPart multiple dropzone label="Attachments" :value="files" :onChange="changed">
    <FileInputInputInputPart />
    <div data-slot="row">
      <p data-slot="hint">Drop files here.</p>
      <FileInputInputTriggerPart>Upload Files</FileInputInputTriggerPart>
    </div>
    <FileInputInputDropzonePart data-variant="overlay">
      <div data-slot="stack"><p>Drop to attach</p></div>
    </FileInputInputDropzonePart>
    <FileInputInputListPart aria-label="Attachments">
      <FileInputInputItemPart v-for="(file, index) in files" :key="index + ':' + file.name" :index="index">
        <span>{{ file.name }}</span>
        <span data-slot="hint">{{ formatFileSize(file.size) }}</span>
        <FileInputInputItemRemovePart :index="index" :aria-label="'Remove ' + file.name">×</FileInputInputItemRemovePart>
      </FileInputInputItemPart>
    </FileInputInputListPart>
  </FileInputRootPart>
</template>
