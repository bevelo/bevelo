<!--
  The Vue version of components/input/react/basic.tsx (input-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Input } from "@bevelo/vue";

  const log = ref("nothing typed yet");

  function changed(value: string): void {
    log.value = value === "" ? "empty" : '"' + value + '"';
  }

  function entered(value: string): void {
    log.value = "submitted " + value;
  }
</script>

<template>
  <div class="stack">
    <Input
      label="Search"
      type="search"
      placeholder="Type and press Enter"
      autocomplete="off"
      @change="changed"
      @enter="entered"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
