<!--
  The Svelte port of components/toolbar/react/icons.tsx (toolbar-icons): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Toolbar } from "@bevelo/svelte";
  import type { ToolbarItem } from "@bevelo/core";

  const items: readonly ToolbarItem[] = [
    {
      value: "undo",
      label: "Undo",
      icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["↶"] }],
    },
    {
      value: "redo",
      label: "Redo",
      icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["↷"] }],
    },
    {
      value: "zoom-in",
      label: "Zoom in",
      icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["+"] }],
    },
    {
      value: "zoom-out",
      label: "Zoom out",
      icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["-"] }],
    },
  ];
  let log = $state("nothing activated");

  function changed(value: string): void {
    log = value;
  }
</script>

<div class="stack">
  <Toolbar label="Zoom and history" {items} onClick={changed} />
  <p class="muted" data-log>last action: {log}</p>
</div>
