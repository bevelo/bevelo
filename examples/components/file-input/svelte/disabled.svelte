<!--
  The Svelte port of components/file-input/react/disabled.tsx (file-input-disabled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { FileInput } from "@bevelo/svelte";

  function chosen(): void {
    // Refused before this can run; kept here so the callback is a real one.
  }
</script>

<FileInput label="Read-only receipt" disabled dropzone onChange={chosen} />
