<!--
  The Vue version of components/toggle-group/react/vertical-rtl.tsx (toggle-group-vertical-rtl): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ToggleGroup } from "@bevelo/vue";

  const formatting = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];
</script>

<template>
  <div class="row">
    <ToggleGroup
      label="Vertical formatting"
      orientation="vertical"
      :items="formatting"
      :default-value="['bold']"
    />
    <div dir="rtl">
      <ToggleGroup
        label="Formatting, right to left"
        :items="formatting"
        :default-value="['underline']"
      />
    </div>
  </div>
</template>
