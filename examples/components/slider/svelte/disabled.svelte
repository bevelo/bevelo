<!--
  The Svelte port of components/slider/react/disabled.tsx (slider-disabled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Slider } from "@bevelo/svelte";
</script>

<Slider label="Volume" defaultValue={40} disabled />
