<!--
  The Svelte port of components/alert-dialog/react/decision.tsx (alert-dialog-decision): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { AlertDialog } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  const body: Child[] = ["This cannot be undone."];

  let open = $state(false);
  let log = $state("nothing answered yet");

  function changed(next: boolean, details: { readonly reason: string }): void {
    log = "onOpenChange(" + next + ", " + details.reason + ")";
  }

  function confirmed(): void {
    log = "confirmed: the project was deleted";
  }

  function cancelled(): void {
    log = "cancelled: nothing changed";
  }
</script>

<div class="stack">
  <div class="row">
    <button type="button" onclick={() => (open = true)}>Delete project</button>
  </div>
  <AlertDialog
    bind:open
    label="Delete project"
    description="The project, its history and its open tasks are removed for everyone."
    confirmLabel="Delete"
    cancelLabel="Keep"
    children={body}
    onOpenChange={changed}
    onConfirm={confirmed}
    onCancel={cancelled}
  />
  <p data-log>{log}</p>
</div>
