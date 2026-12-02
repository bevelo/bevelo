<script lang="ts">
  import Meter from "../src/meter.svelte";
  import Progress from "../src/progress.svelte";
  import { MeterIndicator, MeterLabel, MeterTrack, MeterValue, ProgressIndicator, ProgressLabel, ProgressTrack, ProgressValue } from "../src/index";

  let { kind, value }: { kind: "progress" | "meter"; value: number } = $props();
</script>

{#if kind === "progress"}
  <Progress {value} label="Battery" showLabel>
    <ProgressLabel>Battery</ProgressLabel>
    <ProgressValue>
      {#snippet children(state)}{state.status === "complete" ? "Charged" : `${state.text} charged`}{/snippet}
    </ProgressValue>
    <ProgressTrack>
      <ProgressIndicator data-variant="low" />
    </ProgressTrack>
  </Progress>
{:else}
  <Meter {value} label="Disk" showLabel>
    <MeterLabel>Disk</MeterLabel>
    <MeterValue>
      {#snippet children(state)}{`${state.text} used`}{/snippet}
    </MeterValue>
    <MeterTrack>
      <MeterIndicator />
    </MeterTrack>
  </Meter>
{/if}
