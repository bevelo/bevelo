<!--
  The Vue version of components/toggle/react/disabled.tsx (toggle-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Toggle } from "@bevelo/vue";
</script>

<template>
  <div class="row">
    <Toggle label="Locked on" default-pressed disabled />
    <Toggle label="Locked off" disabled />
  </div>
</template>
