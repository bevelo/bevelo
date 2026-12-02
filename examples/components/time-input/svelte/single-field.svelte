<!--
  The Svelte port of components/time-input/react/single-field.tsx (time-input-single-field): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { TimeInput } from "@bevelo/svelte";
  import type { TimeValue } from "@bevelo/core";

  let log = $state("no change yet");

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
    label="Doors open"
    singleField
    minuteStep={15}
    defaultValue={{ hour: 9, minute: 0 }}
    onChange={changed}
  />
  <p data-log>reported: {log}</p>
  <p class="muted">
    Type nonsense and press Enter: the text settles back to the time already in effect.
  </p>
</div>
