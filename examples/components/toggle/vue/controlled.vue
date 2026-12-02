<!--
  The Vue version of components/toggle/react/controlled.tsx (toggle-controlled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Toggle } from "@bevelo/vue";

  const pressed = ref(false);

  function flip(): void {
    pressed.value = !pressed.value;
  }
</script>

<template>
  <div class="stack">
    <Toggle label="Show outlines" v-model="pressed" />
    <p data-log>host state: pressed={{ pressed }}</p>
    <button type="button" @click="flip">Change it from the host</button>
  </div>
</template>
