<!--
  The Vue version of components/tabs/react/manual.tsx (tabs-manual): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Tabs } from "@bevelo/vue";

  const value = ref("inbox");

  const items = [
    { value: "inbox", label: "Inbox", content: [{ tag: "p", children: ["Selected when the host was last told."] }] },
    { value: "drafts", label: "Drafts", content: [{ tag: "p", children: ["Arrow here and the panel stays on Inbox until you press Enter."] }] },
    { value: "sent", label: "Sent", content: [{ tag: "p", children: ["Nothing new since Tuesday."] }] },
    { value: "archive", label: "Archive", disabled: true, content: [{ tag: "p", children: ["Never shown: the tab cannot be selected."] }] },
  ];
</script>

<template>
  <div class="stack">
    <Tabs
      label="Mailboxes"
      activation-mode="manual"
      v-model="value"
      :items="items"
    />
    <p data-log>selected: {{ value }}</p>
  </div>
</template>
