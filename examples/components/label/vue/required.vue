<!--
  The Vue version of components/label/react/required.tsx (label-required): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Input, Label } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <Label label="Full name" for="label-required-name" required />
    <Input id="label-required-name" required autocomplete="name" />
    <p class="muted">The marker is visual only; the control carries required.</p>
  </div>
</template>
