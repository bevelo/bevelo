<!--
  The Svelte port of components/toast/react/position.tsx (toast-position): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Toast } from "@bevelo/svelte";
  import type { ToastMessage, ToastPosition } from "@bevelo/core";

  let position = $state<ToastPosition>("top-center");
  let messages = $state<ToastMessage[]>([
    { id: "away", title: "You are back online", status: "success" },
  ]);

  function dismissed(id: string): void {
    messages = messages.filter((message) => message.id !== id);
  }
</script>

<div class="stack">
  <div class="row">
    <button type="button" onclick={() => (position = "top-center")}>top-center</button>
    <button type="button" onclick={() => (position = "bottom-right")}>bottom-right</button>
    <button
      type="button"
      onclick={() => (messages = [{ id: "away", title: "You are back online", status: "success" }])}
    >
      Show the message again
    </button>
  </div>
  <Toast {position} {messages} onDismiss={dismissed} />
  <p data-log>region data-position: {position}</p>
</div>
