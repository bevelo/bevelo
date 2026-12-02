<!--
  The Vue version of components/password-input/react/controlled.tsx (password-input-controlled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Button, PasswordInput } from "@bevelo/vue";

  const value = ref("correct horse");

  function suggest(): void {
    value.value = "battery-staple-19";
  }

  function clear(): void {
    value.value = "";
  }
</script>

<template>
  <div class="stack">
    <PasswordInput v-model="value" label="New password" />
    <div class="row">
      <Button label="Suggest one" @click="suggest" />
      <Button label="Clear" @click="clear" />
    </div>
    <p data-log>{{ value === "" ? "empty" : value.length + " characters held by the host" }}</p>
  </div>
</template>
