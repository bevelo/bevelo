<!--
  The Vue version of components/rating/react/disabled.tsx (rating-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Rating } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <Rating :value="2" disabled label="Your last rating" />
    <p class="muted">The root carries aria-disabled and data-disabled.</p>
  </div>
</template>
