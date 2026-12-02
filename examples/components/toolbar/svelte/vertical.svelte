<!--
  The Svelte port of components/toolbar/react/vertical.tsx (toolbar-vertical): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Toolbar } from "@bevelo/svelte";
  import type { ToolbarItem } from "@bevelo/core";

  const items: readonly ToolbarItem[] = [
    { value: "undo", label: "Undo" },
    { value: "redo", label: "Redo", disabled: true },
  ];
  let log = $state("nothing activated");

  function changed(value: string): void {
    log = value;
  }
</script>

<div class="stack">
  <Toolbar label="History" orientation="vertical" {items} onClick={changed} />
  <p class="muted" data-log>last action: {log}</p>
</div>
