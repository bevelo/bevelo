<!--
  The Vue version of components/number-input/react/states.tsx (number-input-states): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { NumberInput } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <NumberInput label="Disabled quantity" :default-value="5" disabled />
    <p class="muted">disabled: no focus, no steps.</p>
    <NumberInput label="Read-only tax rate" :default-value="20" read-only />
    <p class="muted">readOnly: focusable, value kept, still refuses steps.</p>
  </div>
</template>
