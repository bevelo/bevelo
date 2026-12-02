<!--
  The Svelte port of components/toast/react/schedule.tsx (toast-schedule): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Toast } from "@bevelo/svelte";
  import type { ToastMessage, ToastSchedule } from "@bevelo/core";

  let messages = $state<ToastMessage[]>([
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
    messages = messages.filter((message) => message.id !== id);
    queued = null;
  }

  function fire(): void {
    const run = queued;
    queued = null;
    run?.();
  }
</script>

<div class="stack">
  <Toast {messages} onDismiss={dismissed} {schedule} />
  <button type="button" disabled={messages.length === 0} onclick={fire}>
    Fire the queued dismiss
  </button>
  <p class="muted">
    Cancel first with the close button: the queued callback is cancelled with the message,
    so the button has nothing left to fire.
  </p>
</div>
