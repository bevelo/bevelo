<!--
  The Vue version of components/password-input/react/disabled.tsx (password-input-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { PasswordInput } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <PasswordInput default-value="cannot-edit" disabled label="Password" />
    <p class="muted">The wrapper carries data-disabled.</p>
  </div>
</template>
