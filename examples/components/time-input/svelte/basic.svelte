<!--
  The Svelte port of components/time-input/react/basic.tsx (time-input-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { TimeInput } from "@bevelo/svelte";

  interface Time {
    hour: number;
    minute: number;
  }

  let log = $state("no change yet");

  function format(value: Time | undefined): string {
    if (value === undefined) {
      return "nothing";
    }
    return String(value.hour).padStart(2, "0") + ":" + String(value.minute).padStart(2, "0");
  }

  function changed(value: Time | undefined): void {
    log = format(value);
  }
</script>

<div class="stack">
  <TimeInput label="Starts at" defaultValue={{ hour: 9, minute: 30 }} onChange={changed} />
  <p data-log>reported: {log}</p>
</div>
