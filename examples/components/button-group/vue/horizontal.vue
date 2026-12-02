<!--
  The Vue version of components/button-group/react/horizontal.tsx (button-group-horizontal): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Button } from "@bevelo/vue";

  const log = ref("nothing pressed yet");

  function saved(): void {
    log.value = "saved a draft";
  }

  function previewed(): void {
    log.value = "previewed";
  }

  function published(): void {
    log.value = "published";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <div role="group" aria-label="Document actions" aria-orientation="horizontal" data-attached="">
        <Button label="Save draft" @click="saved" />
        <Button label="Preview" @click="previewed" />
        <Button label="Publish" @click="published" />
      </div>
    </div>
    <p data-log class="muted">{{ log }}</p>
  </div>
</template>
