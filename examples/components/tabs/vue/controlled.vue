<!--
  The Vue version of components/tabs/react/controlled.tsx (tabs-controlled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Tabs } from "@bevelo/vue";

  const value = ref("inbox");

  const items = [
    { value: "inbox", label: "Inbox", content: [{ tag: "p", children: ["Four unread messages."] }] },
    { value: "drafts", label: "Drafts", content: [{ tag: "p", children: ["Two drafts, both unsent for a week."] }] },
    { value: "sent", label: "Sent", content: [{ tag: "p", children: ["Nothing new since Tuesday."] }] },
  ];
</script>

<template>
  <div class="stack">
    <Tabs label="Messages" v-model="value" :items="items" />
    <p data-log>host value: {{ value }}</p>
    <button type="button" @click="value = 'sent'">Select Sent from the host</button>
  </div>
</template>
