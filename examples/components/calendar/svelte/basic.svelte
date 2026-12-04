<!--
  The Svelte port of components/calendar/react/basic.tsx (calendar-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Calendar } from "@bevelo/svelte";

  let selected = $state<unknown>("2026-10-16");

  function chosen(next: unknown): void {
    selected = next;
  }
</script>

<div class="stack">
  <Calendar defaultValue="2026-10-16" onChange={chosen} />
  <p data-log>selected: {selected ?? "nothing selected"}</p>
</div>
