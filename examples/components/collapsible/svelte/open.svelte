<!--
  The Svelte port of components/collapsible/react/open.tsx (collapsible-open): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Collapsible } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  const body: Child[] = [
    "1.4: keyboard table for every disclosure.",
    "1.3: ids are stable for the life of the instance.",
  ];
</script>

<Collapsible id="release-notes" defaultOpen label="Release notes" children={body} />
