<!--
  The Vue version of components/listbox/react/basic.tsx (listbox-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Listbox } from "@bevelo/vue";

  const topics = [
    { value: "comments", label: "Comments" },
    { value: "mentions", label: "Mentions" },
    { value: "reactions", label: "Reactions" },
    { value: "sign-ins", label: "New sign-ins" },
    { value: "billing", label: "Billing" },
  ];
</script>

<template>
  <div class="stack">
    <Listbox label="Email me about" multiple indicator :default-value="['mentions']" :options="topics" />
    <p class="muted">Hold Shift to select a range, or Ctrl or ⌘ to add one.</p>
  </div>
</template>
