<!--
  The Vue version of components/input/react/controlled.tsx (input-controlled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Input } from "@bevelo/vue";

  const value = ref("42");

  function changed(next: string): void {
    if (/^d*$/.test(next)) {
      value.value = next;
    }
  }
</script>

<template>
  <div class="stack">
    <Input label="Quantity" input-mode="numeric" :value="value" @change="changed" />
    <p class="muted" data-log>value prop "{{ value }}"</p>
  </div>
</template>
