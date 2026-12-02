<!--
  The Svelte port of components/file-input/react/multiple-dropzone.tsx (file-input-multiple-dropzone): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { FileInput } from "@bevelo/svelte";

  let log = $state("no files chosen");

  function chosen(files: File[]): void {
    log = files.length === 0 ? "no files chosen" : files.map((file) => file.name).join(", ");
  }
</script>

<div class="stack">
  <FileInput label="Evidence" multiple dropzone onChange={chosen} />
  <p class="muted" data-log>{log}</p>
</div>
