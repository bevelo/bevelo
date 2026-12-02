<!--
  The Svelte port of components/toggle-group/react/controlled.tsx (toggle-group-controlled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { ToggleGroup } from "@bevelo/svelte";

  let pressed = $state<string[]>(["italic"]);

  const formatting = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];
</script>

<div class="stack">
  <ToggleGroup
    label="Controlled formatting"
    items={formatting}
    bind:value={pressed}
  />
  <div class="row">
    <button type="button" onclick={() => (pressed = [])}>Clear from the host</button>
    <p class="muted" data-log>{pressed.length === 0 ? "nothing pressed" : pressed.join(" + ")}</p>
  </div>
</div>
