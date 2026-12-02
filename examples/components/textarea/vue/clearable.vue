<!--
  The Vue version of components/textarea/react/clearable.tsx (textarea-clearable): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Textarea } from "@bevelo/vue";

  const log = ref("nothing cleared yet");

  function cleared(): void {
    log.value = "cleared by the component; the host was told";
  }
</script>

<template>
  <div class="stack">
    <Textarea
      label="Search notes"
      :rows="2"
      clearable
      default-value="deploy log"
      @clear="cleared"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
