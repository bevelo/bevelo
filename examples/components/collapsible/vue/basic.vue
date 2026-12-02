<!--
  The Vue version of components/collapsible/react/basic.tsx (collapsible-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Collapsible } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const body: Child[] = ["Orders placed before 15:00 ship the same working day."];
</script>

<template>
  <Collapsible label="Shipping details" :children="body" />
</template>
