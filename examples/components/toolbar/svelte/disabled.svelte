<!--
  The Svelte port of components/toolbar/react/disabled.tsx (toolbar-disabled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Toolbar } from "@bevelo/svelte";
  import type { ToolbarItem } from "@bevelo/core";

  const items: readonly ToolbarItem[] = [
    { value: "cut", label: "Cut" },
    { value: "copy", label: "Copy" },
    { value: "paste", label: "Paste" },
    { value: "paste-special", label: "Paste special", disabled: true },
    { value: "clear", label: "Clear" },
  ];
  let log = $state("nothing activated");

  function changed(value: string): void {
    log = value;
  }
</script>

<div class="stack">
  <Toolbar label="Clipboard" {items} disabled onClick={changed} />
  <p class="muted" data-log>last action: {log}</p>
</div>
