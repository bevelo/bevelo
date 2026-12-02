<!--
  The Svelte port of components/trigger-menu/react/basic.tsx (trigger-menu-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { TriggerMenu } from "@bevelo/svelte";
  import type { MenuItem } from "@bevelo/core";

  const items: readonly MenuItem[] = [
    { id: "new", label: "New file", shortcut: "mod+N" },
    { id: "open", label: "Open...", shortcut: "mod+O" },
    { id: "save", label: "Save", shortcut: "mod+S" },
    { id: "separator-1", label: "", kind: "separator" },
    { id: "delete", label: "Delete", disabled: true },
  ];
  let chosen = $state("nothing chosen");

  function selected(id: string): void {
    chosen = id;
  }
</script>

<div class="stack">
  <TriggerMenu triggerLabel="File actions" {items} onSelect={selected} />
  <p class="muted" data-log>chosen: {chosen}</p>
</div>
