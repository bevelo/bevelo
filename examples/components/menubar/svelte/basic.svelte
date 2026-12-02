<!--
  The Svelte port of components/menubar/react/basic.tsx (menubar-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Menubar } from "@bevelo/svelte";

  const items = [
    { value: "file", label: "File" },
    { value: "edit", label: "Edit" },
    { value: "view", label: "View" },
  ];
  let expanded = $state("");
  let log = $state("nothing reported yet");

  function opened(value: string): void {
    expanded = value;
    log = "open requested: " + value;
  }

  function closed(): void {
    expanded = "";
    log = "close requested";
  }
</script>

<div class="stack">
  <Menubar label="Editor" {items} {expanded} onMenuOpen={opened} onMenuClose={closed} />
  <p data-log class="muted">{log}</p>
  <p class="muted">expanded: {expanded === "" ? "none" : expanded}</p>
</div>
