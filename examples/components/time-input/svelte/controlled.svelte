<!--
  The Svelte port of components/time-input/react/controlled.tsx (time-input-controlled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { TimeInput } from "@bevelo/svelte";
  import type { TimeValue } from "@bevelo/core";

  let value = $state<TimeValue | undefined>({ hour: 7, minute: 45 });

  function format(next: TimeValue | undefined): string {
    if (next === undefined) {
      return "no time";
    }
    return String(next.hour).padStart(2, "0") + ":" + String(next.minute).padStart(2, "0");
  }
</script>

<div class="stack">
  <TimeInput label="Stand-up" bind:value minuteStep={15} />
  <p data-log>host value: {format(value)}</p>
  <button type="button" onclick={() => (value = { hour: 16, minute: 20 })}>
    Set 16:20 from the host
  </button>
</div>
