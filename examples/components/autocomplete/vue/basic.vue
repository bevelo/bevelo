<!--
  The Vue version of components/autocomplete/react/basic.tsx (autocomplete-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Autocomplete } from "@bevelo/vue";

  const options = ["Apple", "Apricot", "Banana", "Blueberry", "Cherry", "Date"];
  const log = ref("nothing chosen yet");

  function changed(value: string): void {
    log.value = value;
  }
</script>

<template>
  <div class="stack">
    <Autocomplete label="Fruit" :options="options" @change="changed" />
    <p data-log>{{ log }}</p>
  </div>
</template>
