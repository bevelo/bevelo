<!--
  The Svelte port of components/toast/react/statuses.tsx (toast-statuses): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Toast } from "@bevelo/svelte";
  import type { ToastMessage } from "@bevelo/core";

  const allStatuses: readonly ToastMessage[] = [
    { id: "info", title: "Sync started", description: "Pulling 1,204 contacts.", status: "info" },
    { id: "success", title: "Contacts synced", description: "1,204 written, none skipped.", status: "success" },
    { id: "warning", title: "Two fields ignored", description: "The CSV has no company column.", status: "warning" },
    { id: "error", title: "Import stopped", description: "Row 508 has an unreadable date.", status: "error" },
  ];
  let messages = $state<readonly ToastMessage[]>(allStatuses);

  function dismissed(id: string): void {
    messages = messages.filter((message) => message.id !== id);
  }
</script>

<div class="stack">
  <Toast label="Import notifications" {messages} onDismiss={dismissed} />
  <div class="row">
    <button type="button" onclick={() => (messages = allStatuses)}>Show all four again</button>
  </div>
</div>
