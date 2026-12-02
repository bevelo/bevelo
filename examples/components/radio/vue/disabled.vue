<!--
  The Vue version of components/radio/react/disabled.tsx (radio-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Radio } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <Radio
      label="Delivery"
      default-value="standard"
      :items="[
        { value: 'standard', label: 'Standard, 3 to 5 days' },
        { value: 'express', label: 'Express, next day' },
        { value: 'pickup', label: 'Collection', disabled: true },
      ]"
    />
    <Radio
      label="Payment method"
      disabled
      default-value="card"
      :items="[
        { value: 'card', label: 'Card' },
        { value: 'invoice', label: 'Invoice' },
      ]"
    />
    <p class="muted">
      A disabled item is skipped by movement and clicks; a disabled group is aria-disabled
      and has no tab stop at all.
    </p>
  </div>
</template>
