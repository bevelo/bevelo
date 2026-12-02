<!--
  The Vue version of components/switch/react/keyboard.tsx (switch-keyboard): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Switch } from "@bevelo/vue";

  const log = ref("nothing toggled yet");

  function changed(checked: boolean): void {
    log.value = "changed to " + (checked ? "on" : "off");
  }
</script>

<template>
  <div class="stack">
    <Switch label="Night shift" @change="changed" />
    <p data-log>{{ log }}</p>
    <p class="muted">Focus it, then press Space: the log changes. Press Enter: nothing is reported.</p>
  </div>
</template>
