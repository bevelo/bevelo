<!--
  The Vue version of components/tabs/react/missing-value.tsx (tabs-missing-value): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Tabs } from "@bevelo/vue";

  const value = ref("archived");

  const items = [
    { value: "inbox", label: "Inbox", content: [{ tag: "p", children: ["Back on a tab that exists."] }] },
    { value: "drafts", label: "Drafts", content: [{ tag: "p", children: ["Two drafts, both unsent for a week."] }] },
  ];
</script>

<template>
  <div class="stack">
    <Tabs label="Messages" v-model="value" :items="items" />
    <p data-log>host value: {{ value }}</p>
    <button type="button" @click="value = 'inbox'">Point the value at a real tab</button>
  </div>
</template>
