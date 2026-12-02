<!--
  The Svelte port of components/toggle-group/react/disabled.tsx (toggle-group-disabled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { ToggleGroup } from "@bevelo/svelte";

  const formatting = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];
  const alignment = [
    { value: "left", label: "Left" },
    { value: "center", label: "Centre", disabled: true },
    { value: "right", label: "Right" },
  ];
</script>

<div class="stack">
  <ToggleGroup label="Disabled group" items={formatting} defaultValue={["italic"]} disabled />
  <ToggleGroup label="One disabled button" items={alignment} defaultValue={["left"]} />
  <p class="muted">
    Tab skips the first group. In the second, ArrowRight moves from Left to Right.
  </p>
</div>
