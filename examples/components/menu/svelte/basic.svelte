<!--
  The Svelte port of components/menu/react/basic.tsx (menu-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Menu } from "@bevelo/svelte";
  import type { MenuItem } from "@bevelo/core";

  const items: MenuItem[] = [
    { id: "rename", label: "Rename", shortcut: "F2" },
    { id: "duplicate", label: "Duplicate", shortcut: "Ctrl+D" },
    { id: "delete", label: "Delete", disabled: true },
  ];

  let trigger: HTMLButtonElement;
  let open = $state(false);
  let log = $state("nothing chosen yet");

  function changed(next: boolean): void {
    open = next;
  }

  function selected(id: string): void {
    log = "chose " + id;
  }
</script>

<div class="stack">
  <div class="row">
    <button bind:this={trigger} type="button" onclick={() => (open = !open)}>Actions</button>
  </div>
  <Menu
    {open}
    label="Actions"
    anchor={() => trigger}
    {items}
    onOpenChange={changed}
    onSelect={selected}
  />
  <p class="muted" data-log>{log}</p>
</div>
