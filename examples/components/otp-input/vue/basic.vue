<!--
  The Vue version of components/otp-input/react/basic.tsx (otp-input-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { OtpInput } from "@bevelo/vue";

  const code = ref("");
  const completed = ref("nothing completed yet");

  function changed(next: string): void {
    code.value = next;
  }

  function finished(next: string): void {
    completed.value = next;
  }
</script>

<template>
  <div class="stack">
    <OtpInput @change="changed" @complete="finished" />
    <p data-log>value: {{ code === "" ? "(empty)" : code }}</p>
    <p data-log>completed: {{ completed }}</p>
  </div>
</template>
