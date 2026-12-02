<!--
  The Svelte port of components/toggle-group/react/multiple.tsx (toggle-group-multiple): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { ToggleGroup } from "@bevelo/svelte";

  let log = $state("bold + underline pressed");

  const formatting = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];

  function changed(values: string[]): void {
    log = values.length === 0 ? "nothing pressed" : values.join(" + ") + " pressed";
  }
</script>

<div class="stack">
  <ToggleGroup
    label="Text style"
    type="multiple"
    items={formatting}
    defaultValue={["bold", "underline"]}
    onChange={changed}
  />
  <p class="muted" data-log>{log}</p>
</div>
