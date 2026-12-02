<!--
  The Vue version of components/toggle/react/icon-only.tsx (toggle-icon-only): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Toggle } from "@bevelo/vue";
</script>

<template>
  <Toggle :icon="[{ tag: 'span', children: ['★'] }]" />
</template>
