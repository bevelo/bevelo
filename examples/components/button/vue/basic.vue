<!--
  The Vue version of components/button/react/basic.tsx (button-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Button } from "@bevelo/vue";

  const log = ref("nothing pressed yet");

  function pressed(_event: Event | undefined, details: { source: string }): void {
    log.value = "pressed via " + details.source;
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <Button label="Save" @click="pressed" />
    </div>
    <p data-log>{{ log }}</p>
  </div>
</template>
