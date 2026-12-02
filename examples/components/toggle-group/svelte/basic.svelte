<!--
  The Svelte port of components/toggle-group/react/basic.tsx (toggle-group-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { ToggleGroup } from "@bevelo/svelte";

  const items = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];
  let log = $state("bold pressed");

  function changed(values: string[]): void {
    log = values.length === 0 ? "nothing pressed" : values.join(" + ") + " pressed";
  }
</script>

<div class="stack">
  <ToggleGroup
    label="Text formatting"
    {items}
    defaultValue={["bold"]}
    onChange={changed}
  />
  <p class="muted" data-log>{log}</p>
</div>
