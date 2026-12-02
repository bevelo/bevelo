<!--
  The Vue version of components/image-cropper/react/basic.tsx (image-cropper-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { onMounted, ref } from "vue";
  import { ImageCropper } from "@bevelo/vue";

  // A data-URI photograph so the example runs offline, as in the React variant.
  const photo =
    "data:image/svg+xml," +
    encodeURIComponent(
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 480 360'>" +
        "<rect width='480' height='360' fill='#2f6fb3'/>" +
        "<circle cx='330' cy='130' r='52' fill='#ffe7b0'/>" +
        "<rect y='250' width='480' height='110' fill='#1d2a33'/>" +
        "</svg>",
    );
  const log = ref("no change yet");
  let ready = false;

  onMounted(() => {
    ready = true;
  });

  function changed(change: { zoom: number; crop: { width: number; height: number } }): void {
    if (ready) {
      log.value =
        "zoom " + change.zoom.toFixed(2) + ", crop " +
        Math.round(change.crop.width) + "x" + Math.round(change.crop.height);
    }
  }
</script>

<template>
  <div class="stack">
    <ImageCropper :src="photo" :aspect="1" label="Portrait crop" @change="changed" />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
