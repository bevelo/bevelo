<!--
  The Vue version of components/toast/react/schedule.tsx (toast-schedule): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Toast } from "@bevelo/vue";
  import type { ToastMessage, ToastSchedule } from "@bevelo/core";

  const messages = ref<ToastMessage[]>([
    {
      id: "expiring",
      title: "Session expiring",
      description: "Dismissed by the queued callback, not by a clock.",
      duration: 3000,
    },
  ]);
  let queued: (() => void) | null = null;

  const schedule: ToastSchedule = (run) => {
    queued = run;
    return {
      cancel: () => {
        queued = null;
      },
    };
  };

  function dismissed(id: string): void {
    messages.value = messages.value.filter((message) => message.id !== id);
    queued = null;
  }

  function fire(): void {
    const run = queued;
    queued = null;
    run?.();
  }
</script>

<template>
  <div class="stack">
    <Toast :messages="messages" @dismiss="dismissed" :schedule="schedule" />
    <button type="button" :disabled="messages.length === 0" @click="fire">
      Fire the queued dismiss
    </button>
    <p class="muted">
      Cancel first with the close button: the queued callback is cancelled with the message,
      so the button has nothing left to fire.
    </p>
  </div>
</template>
