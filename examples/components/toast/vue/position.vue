<!--
  The Vue version of components/toast/react/position.tsx (toast-position): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Toast } from "@bevelo/vue";
  import type { ToastMessage, ToastPosition } from "@bevelo/core";

  const position = ref<ToastPosition>("top-center");
  const messages = ref<ToastMessage[]>([
    { id: "away", title: "You are back online", status: "success" },
  ]);

  function dismissed(id: string): void {
    messages.value = messages.value.filter((message) => message.id !== id);
  }

  function show(): void {
    messages.value = [{ id: "away", title: "You are back online", status: "success" }];
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button type="button" @click="position = 'top-center'">top-center</button>
      <button type="button" @click="position = 'bottom-right'">bottom-right</button>
      <button type="button" @click="show">Show the message again</button>
    </div>
    <Toast :position="position" :messages="messages" @dismiss="dismissed" />
    <p data-log>region data-position: {{ position }}</p>
  </div>
</template>
