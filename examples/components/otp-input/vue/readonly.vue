<!--
  The Vue version of components/otp-input/react/readonly.tsx (otp-input-readonly): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { OtpInput } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <OtpInput :value="'482915'" read-only label="Code sent to your phone" />
    <p class="muted">
      Typing, Backspace and paste are refused; the cells keep their tab stop and carry
      aria-readonly.
    </p>
  </div>
</template>
