<!--
  The Vue version of components/input/react/clearable.tsx (input-clearable): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Input } from "@bevelo/vue";

  const log = ref("nothing cleared yet");

  function changed(value: string): void {
    log.value = value === "" ? "empty" : '"' + value + '"';
  }

  function cleared(): void {
    log.value = "cleared";
  }
</script>

<template>
  <div class="stack">
    <Input
      label="Nickname"
      default-value="ada"
      clearable
      @change="changed"
      @clear="cleared"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
