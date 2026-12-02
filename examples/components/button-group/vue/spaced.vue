<!--
  The Vue version of components/button-group/react/spaced.tsx (button-group-spaced): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Button } from "@bevelo/vue";

  const log = ref("no page change yet");

  function previous(): void {
    log.value = "previous page";
  }

  function next(): void {
    log.value = "next page";
  }

  function last(): void {
    log.value = "last page";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <div role="group" aria-label="Page actions" aria-orientation="horizontal">
        <Button label="Previous" @click="previous" />
        <Button label="Next" @click="next" />
        <Button label="Last" @click="last" />
      </div>
    </div>
    <p data-log class="muted">{{ log }}</p>
  </div>
</template>
