<!--
  The Vue version of components/toggle/react/basic.tsx (toggle-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Toggle } from "@bevelo/vue";

  const log = ref("never pressed");

  function changed(pressed: boolean): void {
    log.value = "pressed=" + pressed;
  }
</script>

<template>
  <div class="stack">
    <Toggle label="Pin to top" @change="changed" />
    <p data-log>{{ log }}</p>
  </div>
</template>
