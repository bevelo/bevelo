<!--
  The Svelte port of components/separator/react/horizontal.tsx (separator-horizontal): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Separator } from "@bevelo/svelte";
</script>

<div class="stack">
  <p>Above the line: the first block of content.</p>
  <Separator label="Section break" />
  <p>Below the line: the next block of content.</p>
</div>
