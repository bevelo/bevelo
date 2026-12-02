<!--
  The Vue version of components/toggle-group/react/disabled.tsx (toggle-group-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ToggleGroup } from "@bevelo/vue";

  const formatting = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];
  const alignment = [
    { value: "left", label: "Left" },
    { value: "center", label: "Centre", disabled: true },
    { value: "right", label: "Right" },
  ];
</script>

<template>
  <div class="stack">
    <ToggleGroup
      label="Disabled group"
      :items="formatting"
      :default-value="['italic']"
      disabled
    />
    <ToggleGroup label="One disabled button" :items="alignment" :default-value="['left']" />
    <p class="muted">
      Tab skips the first group. In the second, ArrowRight moves from Left to Right.
    </p>
  </div>
</template>
