<!--
  The Vue version of components/password-input/react/basic.tsx (password-input-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { PasswordInput } from "@bevelo/vue";

  const length = ref(0);

  function changed(next: string): void {
    length.value = next.length;
  }
</script>

<template>
  <div class="stack">
    <PasswordInput @change="changed" />
    <p data-log>{{ length === 0 ? "empty" : length + " characters typed" }}</p>
    <p class="muted">
      The Show/Hide button is part of the component; pressing it keeps the caret in the field.
    </p>
  </div>
</template>
