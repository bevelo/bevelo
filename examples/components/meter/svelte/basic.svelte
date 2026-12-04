<!--
  The Svelte port of components/meter/react/basic.tsx (meter-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Meter } from "@bevelo/svelte";
</script>

<Meter value={68} label="Storage used" />
