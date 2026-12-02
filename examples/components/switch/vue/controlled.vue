<!--
  The Vue version of components/switch/react/controlled.tsx (switch-controlled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Switch } from "@bevelo/vue";

  const checked = ref(false);
</script>

<template>
  <div class="stack">
    <Switch
      label="Send anonymous usage data"
      v-model="checked"
    />
    <p data-log>host state: checked={{ checked }}</p>
    <button type="button" @click="checked = true">Turn on from the host</button>
  </div>
</template>
