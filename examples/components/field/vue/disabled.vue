<!--
  The Vue version of components/field/react/disabled.tsx (field-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Field } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const control: Child[] = [
    {
      tag: "input",
      attrs: {
        id: "workspace-name",
        value: "acme",
        readonly: true,
        disabled: true,
        "aria-describedby": "workspace-name-hint",
      },
    },
  ];
</script>

<template>
  <Field
    id="workspace-name"
    label="Workspace name"
    hint="Read-only for the free plan."
    disabled
    :children="control"
  />
</template>
