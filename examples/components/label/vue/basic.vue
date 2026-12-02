<!--
  The Vue version of components/label/react/basic.tsx (label-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Input, Label } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <Label label="Email address" for="label-basic-email" />
    <Input id="label-basic-email" type="email" placeholder="you@example.com" />
  </div>
</template>
