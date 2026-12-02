<!--
  The Svelte port of components/toolbar/react/controller.tsx: a button and
  Alt+F10 in the notes move focus into the toolbar through its exported api().
-->
<script lang="ts">
  import { Toolbar } from "@bevelo/svelte";
  import type { ToolbarItem } from "@bevelo/core";

  const items: ToolbarItem[] = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "link", label: "Insert link" },
  ];

  let toolbar: ReturnType<typeof Toolbar> | undefined = $state(undefined);
  let log = $state("nothing activated");

  function focusToolbar(): void {
    toolbar?.api().focus();
  }

  function shortcut(event: KeyboardEvent): void {
    if (event.altKey && event.key === "F10") {
      event.preventDefault();
      focusToolbar();
    }
  }
</script>

<div class="stack">
  <div class="row">
    <button type="button" onclick={focusToolbar}>Focus Toolbar</button>
  </div>
  <Toolbar bind:this={toolbar} label="Notes formatting" {items} onClick={(value: string) => (log = value)} />
  <textarea aria-label="Notes" placeholder="Type, then press Alt+F10" onkeydown={shortcut}></textarea>
  <p class="muted" data-log>last action: {log}</p>
</div>
