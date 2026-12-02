<!--
  The Vue version of components/button/react/icon.tsx (button-icon): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { icon } from "@bevelo/icons";
  import { ref } from "vue";
  import { Button } from "@bevelo/vue";

  const log = ref("idle");

  function downloaded(): void {
    log.value = "downloaded";
  }

  function opened(): void {
    log.value = "opened";
  }
</script>

<template>
  <div class="row">
    <Button :children="[icon('download'), ' Download']" @click="downloaded" />
    <Button :children="['Open ', icon('external-link')]" @click="opened" />
    <p data-log>last: {{ log }}</p>
  </div>
</template>
