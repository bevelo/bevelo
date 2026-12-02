<!--
  The Svelte port of components/progress/react/render.tsx (progress-render): the same
  composed parts, with a snippet rendering the readout from the part state.
-->
<script lang="ts">
  import { Progress, ProgressIndicator, ProgressLabel, ProgressTrack, ProgressValue } from "@bevelo/svelte";

  const charge = 18;
</script>

<Progress value={charge} label="Battery" showLabel>
  <ProgressLabel>Battery</ProgressLabel>
  <ProgressValue>
    {#snippet children(state)}{state.status === "complete" ? "Charged" : `${state.text} charged`}{/snippet}
  </ProgressValue>
  <ProgressTrack>
    <ProgressIndicator data-variant={charge < 20 ? "destructive" : undefined} />
  </ProgressTrack>
</Progress>
