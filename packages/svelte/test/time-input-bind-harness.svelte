<script lang="ts">
  import type { TimeValue } from "@bevelo/core";
  import TimeInput from "../src/time-input.svelte";

  let { refuse = false, onChange }: { refuse?: boolean; onChange?: (value: TimeValue | undefined) => void } =
    $props();
  let value = $state<TimeValue | undefined>({ hour: 9, minute: 30 });
  const fixed: TimeValue = { hour: 9, minute: 30 };
</script>

{#if refuse}
  <TimeInput bind:value={() => fixed, () => {}} {onChange} />
{:else}
  <TimeInput bind:value {onChange} />
{/if}
<output>{value === undefined ? "none" : `${value.hour}:${value.minute}`}</output>
