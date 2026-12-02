<!--
  The Vue version of components/rating/react/readonly.tsx (rating-readonly): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Rating } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <Rating :value="4" read-only label="Average rating" />
    <p class="muted">
      The arrow keys are still claimed, so the page does not scroll, but the value does not
      change.
    </p>
  </div>
</template>
