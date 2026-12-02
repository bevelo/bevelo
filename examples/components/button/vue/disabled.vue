<!--
  The Vue version of components/button/react/disabled.tsx (button-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Button } from "@bevelo/vue";
</script>

<template>
  <div class="row">
    <Button label="Submit" disabled />
    <Button label="Why not?" disabled focusable-when-disabled />
  </div>
</template>
