<!--
  The Vue version of components/toggle-group/react/multiple.tsx (toggle-group-multiple): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { ToggleGroup } from "@bevelo/vue";

  const log = ref("bold + underline pressed");
  const formatting = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];

  function changed(values: string[]): void {
    log.value = values.length === 0 ? "nothing pressed" : values.join(" + ") + " pressed";
  }
</script>

<template>
  <div class="stack">
    <ToggleGroup
      label="Text style"
      type="multiple"
      :items="formatting"
      :default-value="['bold', 'underline']"
      @change="changed"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
