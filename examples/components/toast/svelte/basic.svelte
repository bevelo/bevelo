<!--
  The Svelte port of components/toast/react/basic.tsx (toast-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Toast } from "@bevelo/svelte";
  import type { ToastMessage } from "@bevelo/core";

  let messages = $state<ToastMessage[]>([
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
    messages = [...messages, { id, title: "Queued message " + next, duration: 4000 }];
    next += 1;
  }

  function dismissed(id: string): void {
    messages = messages.filter((message) => message.id !== id);
  }
</script>

<div class="stack">
  <button type="button" onclick={add}>Add a toast</button>
  <Toast {messages} onDismiss={dismissed} />
</div>
