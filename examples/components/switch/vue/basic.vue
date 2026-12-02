<!--
  The Vue version of components/switch/react/basic.tsx (switch-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Switch } from "@bevelo/vue";

  const log = ref("nothing toggled yet");

  function changed(checked: boolean): void {
    log.value = "checked=" + checked;
  }
</script>

<template>
  <div class="stack">
    <Switch label="Wi-Fi" :default-checked="true" @change="changed" />
    <p data-log>{{ log }}</p>
  </div>
</template>
