<!--
  The Vue version of components/toggle-group/react/controlled.tsx (toggle-group-controlled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { ToggleGroup } from "@bevelo/vue";

  const pressed = ref<string[]>(["italic"]);
  const formatting = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];

  function clear(): void {
    pressed.value = [];
  }
</script>

<template>
  <div class="stack">
    <ToggleGroup
      label="Controlled formatting"
      :items="formatting"
      v-model="pressed"
    />
    <div class="row">
      <button type="button" @click="clear">Clear from the host</button>
      <p class="muted" data-log>{{ pressed.length === 0 ? "nothing pressed" : pressed.join(" + ") }}</p>
    </div>
  </div>
</template>
