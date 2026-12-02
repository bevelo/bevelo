<!--
  The Svelte port of components/button-group/react/formatting.tsx (button-group-formatting): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Button } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  let log = $state("no command chosen yet");

  const bold: Child[] = [
    { tag: "span", attrs: { "aria-hidden": "true" }, children: ["B"] },
    " Bold",
  ];
  const italic: Child[] = [
    { tag: "span", attrs: { "aria-hidden": "true" }, children: ["I"] },
    " Italic",
  ];
  const underline: Child[] = [
    { tag: "span", attrs: { "aria-hidden": "true" }, children: ["U"] },
    " Underline",
  ];
</script>

<div class="stack">
  <div class="row">
    <div role="group" aria-label="Text formatting" aria-orientation="horizontal" data-attached>
      <Button label="Bold" children={bold} onClick={() => (log = "bold")} />
      <Button label="Italic" children={italic} onClick={() => (log = "italic")} />
      <Button label="Underline" children={underline} onClick={() => (log = "underline")} />
    </div>
  </div>
  <p data-log class="muted">{log}</p>
</div>
