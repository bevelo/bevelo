<!--
  The Vue version of components/textarea/react/basic.tsx (textarea-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Textarea } from "@bevelo/vue";

  const log = ref("no Enter yet");

  function entered(value: string): void {
    log.value =
      value === "" ? "Enter on an empty field" : "Enter with " + value.length + " characters";
  }
</script>

<template>
  <div class="stack">
    <Textarea
      label="Release notes"
      placeholder="What changed?"
      :rows="4"
      @enter="entered"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
