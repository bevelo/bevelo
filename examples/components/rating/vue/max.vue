<!--
  The Vue version of components/rating/react/max.tsx (rating-max): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Rating } from "@bevelo/vue";

  const value = ref(7);
</script>

<template>
  <div class="stack">
    <Rating v-model="value" :max="10" label="Willingness to recommend" />
    <p data-log>{{ value + " of 10" }}</p>
  </div>
</template>
