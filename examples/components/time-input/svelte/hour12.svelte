<!--
  The Svelte port of components/time-input/react/hour12.tsx (time-input-hour12): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { TimeInput } from "@bevelo/svelte";
  import type { TimeValue } from "@bevelo/core";

  let log = $state("14:05");

  function format(value: TimeValue | undefined): string {
    if (value === undefined) {
      return "no time";
    }
    return String(value.hour).padStart(2, "0") + ":" + String(value.minute).padStart(2, "0");
  }

  function changed(value: TimeValue | undefined): void {
    log = format(value);
  }
</script>

<div class="stack">
  <TimeInput
    label="Reminder"
    hour12
    minuteStep={5}
    defaultValue={{ hour: 14, minute: 5 }}
    onChange={changed}
  />
  <p data-log>reported: {log}</p>
</div>
