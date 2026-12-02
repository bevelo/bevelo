<!--
  The Svelte port of components/file-input/react/constraints.tsx (file-input-constraints): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { FileInput } from "@bevelo/svelte";
  import { formatFileSize } from "@bevelo/core";

  let log = $state("nothing chosen yet");

  function describe(files: readonly File[]): string {
    return files.length === 0
      ? "nothing chosen yet"
      : files.map((file) => file.name + " (" + formatFileSize(file.size) + ")").join(", ");
  }

  function chosen(files: File[]): void {
    log = describe(files);
  }

  function rejected(items: readonly { file: File; reasons: readonly string[] }[]): void {
    log = items
      .map((item) => item.file.name + " refused (" + formatFileSize(item.file.size) + "): " + item.reasons.join(", "))
      .join("; ");
  }
</script>

<div class="stack">
  <FileInput
    label="Screenshot"
    accept=".png,.jpg,.jpeg,image/webp"
    maxSize={150000}
    onChange={chosen}
    onReject={rejected}
  />
  <p class="muted" data-log>{log}</p>
</div>
