<!--
  The Vue version of components/menubar/react/basic.tsx (menubar-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Menubar } from "@bevelo/vue";

  const items = [
    { value: "file", label: "File" },
    { value: "edit", label: "Edit" },
    { value: "view", label: "View" },
  ];
  const expanded = ref("");
  const log = ref("nothing reported yet");

  function opened(value: string): void {
    expanded.value = value;
    log.value = "open requested: " + value;
  }

  function closed(): void {
    expanded.value = "";
    log.value = "close requested";
  }
</script>

<template>
  <div class="stack">
    <Menubar
      label="Editor"
      :items="items"
      :expanded="expanded"
      @menu-open="opened"
      @menu-close="closed"
    />
    <p data-log class="muted">{{ log }}</p>
    <p class="muted">expanded: {{ expanded === "" ? "none" : expanded }}</p>
  </div>
</template>
