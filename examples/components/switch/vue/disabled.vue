<!--
  The Vue version of components/switch/react/disabled.tsx (switch-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Switch } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <div class="row">
      <Switch label="Off, disabled" disabled />
      <Switch label="On, disabled" :default-checked="true" disabled />
    </div>
    <p class="muted">Press either switch: the press is refused before the state changes.</p>
  </div>
</template>
