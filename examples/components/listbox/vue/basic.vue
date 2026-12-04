<!--
  The Vue version of components/listbox/react/basic.tsx (listbox-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Field, Listbox } from "@bevelo/vue";

  const topics = [
    { value: "comments", label: "Comments" },
    { value: "mentions", label: "Mentions" },
    { value: "reactions", label: "Reactions" },
    { value: "sign-ins", label: "New sign-ins" },
    { value: "billing", label: "Billing" },
  ];
</script>

<template>
  <Field label="Email me about" hint="Hold Shift to select a range, or Ctrl or ⌘ to add one.">
    <Listbox multiple indicator :default-value="['mentions']" :options="topics" />
  </Field>
</template>
