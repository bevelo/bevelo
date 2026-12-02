<!--
  The Svelte port of components/textarea/react/clearable.tsx (textarea-clearable): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Textarea } from "@bevelo/svelte";

  let log = $state("nothing cleared yet");

  function cleared(): void {
    log = "cleared by the component; the host was told";
  }
</script>

<div class="stack">
  <Textarea
    label="Search notes"
    rows={2}
    clearable
    defaultValue="deploy log"
    onClear={cleared}
  />
  <p data-log>{log}</p>
</div>
