<!--
  The Vue version of components/button/react/pending.tsx (button-pending): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Button } from "@bevelo/vue";

  const saved = ref(0);

  async function save(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    saved.value += 1;
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <Button label="Save" @click="save" />
    </div>
    <p data-log>{{ saved === 0 ? "nothing saved yet" : "saved " + saved + " times" }}</p>
  </div>
</template>
