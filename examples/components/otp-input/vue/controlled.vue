<!--
  The Vue version of components/otp-input/react/controlled.tsx (otp-input-controlled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Button, OtpInput } from "@bevelo/vue";

  const code = ref("");

  function fill(): void {
    code.value = "123456";
  }

  function clear(): void {
    code.value = "";
  }
</script>

<template>
  <div class="stack">
    <OtpInput v-model="code" label="Verification code" />
    <div class="row">
      <Button label="Fill 123456" @click="fill" />
      <Button label="Clear" @click="clear" />
    </div>
    <p data-log>value: {{ code === "" ? "(empty)" : code }}</p>
  </div>
</template>
