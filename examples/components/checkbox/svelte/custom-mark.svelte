<!--
  The Svelte port of components/checkbox/react/custom-mark.tsx (checkbox-custom-mark): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { icon } from "@bevelo/icons";
  import { Checkbox } from "@bevelo/svelte";

  let watched = $state(false);
  const mark = [icon("star")];
</script>

<div class="stack">
  <Checkbox
    label="Watch this repository"
    indicator={mark}
    checked={watched}
    onChange={(next) => (watched = next)}
  />
  <Checkbox label="Watch releases" indicator={mark} defaultChecked />
  <p class="muted" data-log>watching: {String(watched)}</p>
  <p class="muted">
    A screen reader reads the label and the checked state, never the star: the mark is
    decoration, and the label is the checkbox's name.
  </p>
</div>
