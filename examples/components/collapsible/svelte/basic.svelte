<!--
  The Svelte port of components/collapsible/react/basic.tsx (collapsible-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Collapsible } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  const body: Child[] = ["Orders placed before 15:00 ship the same working day."];
</script>

<Collapsible label="Shipping details" children={body} />
