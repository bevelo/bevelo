<!--
  The Svelte port of components/calendar/react/basic.tsx (calendar-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Calendar } from "@bevelo/svelte";

  interface Day {
    year: number;
    month: number;
    day: number;
  }

  let selected = $state<Day>({ year: 2024, month: 2, day: 14 });

  function iso(date: Day): string {
    const month = String(date.month).padStart(2, "0");
    const day = String(date.day).padStart(2, "0");
    return date.year + "-" + month + "-" + day;
  }

  function chosen(date: Day): void {
    selected = date;
  }
</script>

<div class="stack">
  <Calendar
    month={{ year: 2024, month: 2, day: 1 }}
    today={{ year: 2024, month: 2, day: 14 }}
    {selected}
    onSelect={chosen}
  />
  <p data-log>selected: {iso(selected)}</p>
</div>
