<!--
  The Svelte port of components/file-input/react/basic.tsx (file-input-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { FileInput } from "@bevelo/svelte";

  let log = $state("no files chosen");

  function chosen(files: File[]): void {
    log = files.length === 0 ? "no files chosen" : files.map((file) => file.name).join(", ");
  }

  function rejected(items: readonly { file: File; reasons: readonly string[] }[]): void {
    log = items.map((item) => item.file.name + " refused: " + item.reasons.join(", ")).join("; ");
  }
</script>

<div class="stack">
  <FileInput label="Attachment" onChange={chosen} onReject={rejected} />
  <p class="muted" data-log>{log}</p>
</div>
