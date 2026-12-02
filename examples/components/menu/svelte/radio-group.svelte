<!--
  The Svelte port of components/menu/react/radio-group.tsx: two radio groups
  whose choice is the host's, reported through the menu's `onChange`.
-->
<script lang="ts">
  import { Menu } from "@bevelo/svelte";
  import type { MenuItem } from "@bevelo/core";

  const POSITIONS = ["Top", "Bottom", "Right"];
  const DENSITIES = ["Compact", "Comfortable"];

  let trigger: HTMLButtonElement;
  let open = $state(false);
  let position = $state("bottom");
  let density = $state("comfortable");
  let log = $state("nothing chosen yet");

  const radios = (options: readonly string[], current: string): MenuItem[] =>
    options.map((option) => ({
      id: option.toLowerCase(),
      label: option,
      kind: "radio",
      checked: option.toLowerCase() === current,
    }));

  const items = $derived<MenuItem[]>([
    { id: "position", label: "Position", kind: "group", children: radios(POSITIONS, position) },
    { id: "separator", label: "", kind: "separator" },
    { id: "density", label: "Density", kind: "group", children: radios(DENSITIES, density) },
  ]);

  function changed(value: string): void {
    if (POSITIONS.some((option) => option.toLowerCase() === value)) {
      position = value;
      log = `Panel at the ${value}`;
    } else {
      density = value;
      log = `${value} density`;
    }
  }
</script>

<div class="stack">
  <div class="row">
    <button bind:this={trigger} type="button" onclick={() => (open = !open)}>Panel</button>
  </div>
  <Menu
    {open}
    label="Panel"
    anchor={() => trigger}
    {items}
    onOpenChange={(next: boolean) => (open = next)}
    onChange={changed}
  />
  <p class="muted" data-log>{log}</p>
</div>
