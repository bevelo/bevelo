<!--
  The Vue version of components/input/react/invalid.tsx (input-invalid): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { computed, ref } from "vue";
  import { Input } from "@bevelo/vue";

  const value = ref("not-an-address");
  const invalid = computed(() => !value.value.includes("@"));
</script>

<template>
  <div class="stack">
    <Input
      label="Contact email"
      type="email"
      v-model="value"
      :invalid="invalid"
      :described-by="invalid ? 'contact-email-error' : ''"
    />
    <p v-if="invalid" class="muted" id="contact-email-error">Enter an address containing @.</p>
    <p v-else class="muted">Address looks plausible.</p>
  </div>
</template>
