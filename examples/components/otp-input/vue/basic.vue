<!--
  The Vue version of components/otp-input/react/basic.tsx (otp-input-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Field, OtpInput } from "@bevelo/vue";
</script>

<template>
  <Field label="Verification code">
    <OtpInput :length="6" :group-size="3" />
  </Field>
</template>
