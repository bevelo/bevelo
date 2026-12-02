<!--
  The Vue version of components/tabs/react/basic.tsx (tabs-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Tabs } from "@bevelo/vue";

  const items = [
    {
      value: "profile",
      label: "Profile",
      content: [{ tag: "p", children: ["Your name, email and avatar, shown wherever you comment."] }],
    },
    {
      value: "notifications",
      label: "Notifications",
      content: [{ tag: "p", children: ["Digest mail is on; mentions are sent immediately."] }],
    },
    {
      value: "billing",
      label: "Billing",
      content: [{ tag: "p", children: ["Three seats are in use."] }],
    },
  ];
</script>

<template>
  <Tabs label="Account" default-value="profile" :items="items" />
</template>
