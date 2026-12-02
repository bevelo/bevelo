<!--
  The Svelte port of components/textarea/react/autoresize.tsx (textarea-autoresize): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Textarea } from "@bevelo/svelte";
</script>

<div class="stack">
  <Textarea
    label="What changed?"
    placeholder="Start typing; the box follows the text."
    rows={1}
    autoResize
  />
  <p class="muted">
    rows still sets the attribute, but the measured height overwrites it as soon as the
    field is fitted.
  </p>
</div>
