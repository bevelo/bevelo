<script lang="ts">
  import DateInput from "../src/date-input.svelte";
  import DateInputSegment from "../src/date-input-segment.svelte";
</script>

<DateInput granularity="day" defaultValue="2026-11-02">
  {#snippet children({ segments })}
    {#each segments as segment (segment.key)}<DateInputSegment {segment} class="custom" />{/each}
  {/snippet}
</DateInput>
