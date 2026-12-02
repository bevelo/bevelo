<!--
  The Vue version of components/input/react/clearable-toggled.tsx (input-clearable-toggled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Input } from "@bevelo/vue";

  const clearable = ref(false);
  const log = ref("nothing cleared yet");

  function changed(value: string): void {
    log.value = value === "" ? "empty" : '"' + value + '"';
  }

  function cleared(): void {
    log.value = "cleared by button or Escape";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button type="button" @click="clearable = !clearable">clearable: {{ clearable ? "on" : "off" }}</button>
    </div>
    <Input
      label="Nickname"
      default-value="ada"
      :clearable="clearable"
      @change="changed"
      @clear="cleared"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
