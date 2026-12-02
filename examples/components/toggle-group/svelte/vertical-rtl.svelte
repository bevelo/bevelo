<!--
  The Svelte port of components/toggle-group/react/vertical-rtl.tsx (toggle-group-vertical-rtl): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { ToggleGroup } from "@bevelo/svelte";

  const formatting = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];
</script>

<div class="row">
  <ToggleGroup
    label="Vertical formatting"
    orientation="vertical"
    items={formatting}
    defaultValue={["bold"]}
  />
  <div dir="rtl">
    <ToggleGroup
      label="Formatting, right to left"
      items={formatting}
      defaultValue={["underline"]}
    />
  </div>
</div>
