<!--
  The Vue version of components/password-input/react/visible.tsx (password-input-visible): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { PasswordInput } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <PasswordInput default-value="trial-code-4821" visible label="Trial password" />
    <p class="muted">
      Only the starting state comes from the prop; after mount the toggle belongs to the
      user.
    </p>
  </div>
</template>
