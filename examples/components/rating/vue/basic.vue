<!--
  The Vue version of components/rating/react/basic.tsx (rating-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Rating } from "@bevelo/vue";

  const value = ref(3);
</script>

<template>
  <div class="stack">
    <Rating v-model="value" label="How was the delivery?" />
    <p data-log>{{ value + " of 5" }}</p>
  </div>
</template>
