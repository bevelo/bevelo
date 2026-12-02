<!--
  The Vue version of components/toggle/react/icon.tsx (toggle-icon): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Toggle } from "@bevelo/vue";
</script>

<template>
  <div class="row">
    <Toggle label="Bold" :icon="[{ tag: 'span', children: ['B'] }]" />
    <Toggle label="Italic" :icon="[{ tag: 'span', children: ['I'] }]" />
  </div>
</template>
