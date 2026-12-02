<!--
  The Vue version of components/field/react/basic.tsx (field-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Field } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const control: Child[] = [
    {
      tag: "input",
      attrs: {
        type: "email",
        id: "account-email",
        name: "email",
        autocomplete: "email",
        required: true,
        "aria-describedby": "account-email-hint",
      },
    },
  ];
</script>

<template>
  <Field
    id="account-email"
    label="Email"
    hint="We use it for sign-in only."
    required
    :children="control"
  />
</template>
