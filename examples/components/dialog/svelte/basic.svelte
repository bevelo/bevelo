<!--
  The Svelte port of components/dialog/react/basic.tsx (dialog-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Dialog } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  const body: Child[] = [
    { tag: "p", children: ["A dialog is a real modal: the page behind it is inert."] },
  ];

  let open = $state(false);
  let log = $state("nothing has happened yet");

  function changed(next: boolean, details: { readonly reason: string }): void {
    log = "onOpenChange(" + next + ", " + details.reason + ")";
  }
</script>

<div class="stack">
  <div class="row">
    <button type="button" onclick={() => (open = true)}>Open settings</button>
  </div>
  <Dialog
    bind:open
    label="Settings"
    description="These changes apply to this document only."
    children={body}
    onOpenChange={changed}
  />
  <p class="muted" data-log>{log}</p>
</div>
