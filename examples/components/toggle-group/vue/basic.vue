<!--
  The Vue version of components/toggle-group/react/basic.tsx (toggle-group-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { ToggleGroup } from "@bevelo/vue";

  const items = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];
  const log = ref("bold pressed");

  function changed(values: string[]): void {
    log.value = values.length === 0 ? "nothing pressed" : values.join(" + ") + " pressed";
  }
</script>

<template>
  <div class="stack">
    <ToggleGroup
      label="Text formatting"
      :items="items"
      :default-value="['bold']"
      @change="changed"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
