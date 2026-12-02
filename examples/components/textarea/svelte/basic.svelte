<!--
  The Svelte port of components/textarea/react/basic.tsx (textarea-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Textarea } from "@bevelo/svelte";

  let log = $state("no Enter yet");

  function entered(value: string): void {
    log = value === "" ? "Enter on an empty field" : "Enter with " + value.length + " characters";
  }
</script>

<div class="stack">
  <Textarea label="Release notes" placeholder="What changed?" rows={4} onEnter={entered} />
  <p data-log>{log}</p>
</div>
