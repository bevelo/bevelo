<!--
  The Svelte port of components/date-picker/react/basic.tsx (date-picker-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { DatePicker } from "@bevelo/svelte";

  interface Day {
    year: number;
    month: number;
    day: number;
  }

  let last = $state("2026-03-18");

  function iso(date: Day | undefined): string {
    if (date === undefined) {
      return "nothing selected";
    }
    const month = String(date.month).padStart(2, "0");
    const day = String(date.day).padStart(2, "0");
    return date.year + "-" + month + "-" + day;
  }

  function changed(date: Day | undefined): void {
    last = iso(date);
  }
</script>

<div class="stack">
  <DatePicker
    label="Start date"
    defaultValue={{ year: 2026, month: 3, day: 18 }}
    onChange={changed}
  />
  <p class="muted" data-log>reported: {last}</p>
</div>
