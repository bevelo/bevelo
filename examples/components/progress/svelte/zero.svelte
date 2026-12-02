<!--
  The Svelte port of components/progress/react/zero.tsx (progress-zero): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Button, Progress } from "@bevelo/svelte";

  let value = $state(0);

  function advance(): void {
    value = Math.min(100, value + 25);
  }
</script>

<div class="stack">
  <Progress {value} label="Indexing files" showValue />
  <div class="row">
    <Button label="Advance 25" onClick={advance} />
    <Button label="Reset" onClick={() => (value = 0)} />
  </div>
  <p data-log>value: {value}</p>
</div>
