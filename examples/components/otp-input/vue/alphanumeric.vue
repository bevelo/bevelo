<!--
  The Vue version of components/otp-input/react/alphanumeric.tsx (otp-input-alphanumeric): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { OtpInput } from "@bevelo/vue";

  const code = ref("");

  function changed(next: string): void {
    code.value = next;
  }
</script>

<template>
  <div class="stack">
    <OtpInput type="alphanumeric" label="Backup code" @change="changed" />
    <p data-log>value: {{ code === "" ? "(empty)" : code }}</p>
  </div>
</template>
