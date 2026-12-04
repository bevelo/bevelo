<!--
  The Vue version of components/carousel/react/basic.tsx (carousel-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Carousel } from "@bevelo/vue";

  const slides = ["Slide one", "Slide two", "Slide three", "Slide four"];
  const index = ref(0);

  function changed(next: number): void {
    index.value = next;
  }
</script>

<template>
  <div class="stack">
    <Carousel label="Example gallery" @change="changed">
      <div v-for="slide in slides" :key="slide">{{ slide }}</div>
    </Carousel>
    <p data-log>slide {{ index + 1 }} of {{ slides.length }}</p>
  </div>
</template>
