<!--
  The Svelte port of components/textarea/react/count.tsx (textarea-count): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Textarea } from "@bevelo/svelte";
</script>

<div class="stack">
  <Textarea
    label="Summary"
    rows={3}
    maxLength={120}
    showCount
    defaultValue="The queue drained twice as fast after the retry window was cut to thirty seconds."
  />
  <p class="muted">
    Delete some text: the count drops. Type past 120 characters: the field refuses the input.
  </p>
</div>
