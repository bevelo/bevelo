<!--
  The Vue version of components/field/react/invalid.tsx (field-invalid): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { computed, ref } from "vue";
  import { Field } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const value = ref("4242");
  const invalid = computed(() => value.value.length < 16);

  const children = computed<Child[]>(() => [
    {
      tag: "input",
      attrs: {
        id: "card-number",
        name: "card-number",
        inputmode: "numeric",
        autocomplete: "cc-number",
        "aria-invalid": invalid.value ? "true" : undefined,
        "aria-describedby": invalid.value
          ? "card-number-hint card-number-error"
          : "card-number-hint",
      },
      on: {
        input: (event) => {
          if (event.target instanceof HTMLInputElement) {
            value.value = event.target.value;
          }
        },
      },
    },
  ]);
</script>

<template>
  <Field
    id="card-number"
    label="Card number"
    hint="16 digits, no spaces."
    :error="invalid ? 'That is not 16 digits.' : ''"
    :invalid="invalid"
    :children="children"
  />
</template>
