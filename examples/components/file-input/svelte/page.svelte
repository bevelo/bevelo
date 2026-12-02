<!--
  The Svelte port of components/file-input/react/page.tsx (file-input-page):
  the host's own row content through the `item` snippet, and its own trigger,
  drop zone and remove labels.
-->
<script lang="ts">
  import { FileInput } from "@bevelo/svelte";
</script>

<FileInput multiple dropzone label="Attachments" chooseFilesLabel="Upload Files">
  {#snippet dropLabel()}<div data-slot="stack"><p>Drop to attach</p></div>{/snippet}
  {#snippet item({ file })}<span>{file.name}</span>{/snippet}
  {#snippet removeLabel()}<span aria-hidden="true">×</span>{/snippet}
</FileInput>
