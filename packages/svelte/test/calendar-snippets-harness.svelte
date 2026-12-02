<script lang="ts">
  import Calendar from "../src/calendar.svelte";

  let { onChange }: { onChange?: (value: unknown, details: unknown) => void } = $props();
</script>

<Calendar mode="single" defaultValue="2026-10-16" {onChange}>
  {#snippet heading({ label })}Shown: {label}{/snippet}
  {#snippet weekday({ label })}<b>{label}</b>{/snippet}
  {#snippet day(state)}{state.selected ? `[${state.label}]` : state.label}{/snippet}
</Calendar>
