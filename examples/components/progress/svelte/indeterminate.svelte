<!--
  The Svelte port of components/progress/react/indeterminate.tsx (progress-indeterminate): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Progress } from "@bevelo/svelte";
</script>

<div class="stack">
  <Progress label="Waiting for the server" showValue />
  <p class="muted">
    aria-valuenow and the data-value/data-percent hooks are absent, and the element
    carries data-indeterminate.
  </p>
</div>
