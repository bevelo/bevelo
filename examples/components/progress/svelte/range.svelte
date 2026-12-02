<!--
  The Svelte port of components/progress/react/range.tsx (progress-range): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Progress } from "@bevelo/svelte";
</script>

<Progress
  min={0}
  max={10}
  value={7}
  valueText="7 of 10 files copied"
  showValue
  label="Files copied"
/>
