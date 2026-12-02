<!--
  The Vue version of components/toast/react/basic.tsx (toast-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Toast } from "@bevelo/vue";
  import type { ToastMessage } from "@bevelo/core";

  const messages = ref<ToastMessage[]>([
    {
      id: "saved",
      title: "Draft saved",
      description: "Kept locally until you publish.",
      duration: 4000,
    },
  ]);
  let next = 1;

  function add(): void {
    const id = "queued-" + next;
    messages.value = [
      ...messages.value,
      { id, title: "Queued message " + next, duration: 4000 },
    ];
    next += 1;
  }

  function dismissed(id: string): void {
    messages.value = messages.value.filter((message) => message.id !== id);
  }
</script>

<template>
  <div class="stack">
    <button type="button" @click="add">Add a toast</button>
    <Toast :messages="messages" @dismiss="dismissed" />
  </div>
</template>
