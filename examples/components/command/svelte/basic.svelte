<!--
  The Svelte port of components/command/react/basic.tsx (command-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Command } from "@bevelo/svelte";
  import type { CommandGroup } from "@bevelo/core";

  const groups: readonly CommandGroup[] = [
    {
      id: "file",
      label: "File",
      items: [
        { id: "new-file", label: "New file", shortcut: "mod+n" },
        { id: "save", label: "Save", shortcut: "mod+s" },
      ],
    },
    {
      id: "edit",
      label: "Edit",
      items: [
        { id: "rename", label: "Rename", keywords: ["title", "name"] },
        { id: "delete", label: "Delete permanently", disabled: true },
      ],
    },
  ];

  let open = $state(false);
  let last = $state("nothing run yet");

  function changed(next: boolean): void {
    open = next;
  }

  function ran(id: string): void {
    last = id;
  }
</script>

<div class="stack">
  <button type="button" onclick={() => (open = true)}>Open command palette</button>
  <p class="muted" data-log>last run: {last}</p>
  <Command {open} {groups} onOpenChange={changed} onRun={ran} />
</div>
