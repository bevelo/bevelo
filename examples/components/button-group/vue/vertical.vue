<!--
  The Vue version of components/button-group/react/vertical.tsx (button-group-vertical): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Button } from "@bevelo/vue";

  const log = ref("zoom unchanged");

  function zoomedIn(): void {
    log.value = "zoomed in";
  }

  function zoomedOut(): void {
    log.value = "zoomed out";
  }

  function reset(): void {
    log.value = "zoom reset";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <div
        role="group"
        aria-label="Zoom"
        aria-orientation="vertical"
        data-attached=""
      >
        <Button label="Zoom in" @click="zoomedIn" />
        <Button label="Zoom out" @click="zoomedOut" />
        <Button label="Reset zoom" @click="reset" />
      </div>
    </div>
    <p data-log class="muted">{{ log }}</p>
  </div>
</template>
