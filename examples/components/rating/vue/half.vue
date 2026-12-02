<!--
  The Vue version of components/rating/react/half.tsx (rating-half): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Rating } from "@bevelo/vue";

  const value = ref(2.5);
</script>

<template>
  <div class="stack">
    <Rating v-model="value" allow-half label="Quality" />
    <p data-log>{{ value + " of 5" }}</p>
  </div>
</template>
