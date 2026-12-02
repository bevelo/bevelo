<!--
  The Svelte port of components/progress/react/clamped.tsx (progress-clamped): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Progress } from "@bevelo/svelte";
</script>

<div class="stack">
  <Progress value={140} label="Downloading update" showValue />
  <p class="muted">aria-valuenow is 100 and data-percent is 100.</p>
</div>
