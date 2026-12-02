<!--
  The Svelte port of components/collapsible/react/disabled.tsx (collapsible-disabled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Collapsible } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  const closed: Child[] = ["This content cannot be revealed from the trigger."];
  const locked: Child[] = ["Already open, and the trigger cannot close it."];
</script>

<div class="stack">
  <Collapsible label="Unavailable section" disabled children={closed} />
  <Collapsible label="Locked open section" defaultOpen disabled children={locked} />
</div>
