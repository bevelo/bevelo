<script lang="ts">
  // The Svelte adapter for `Calendar` on the headless path: the primitive owns
  // the month machine, the grid math and the tab stop; Svelte owns the cells
  // and the focus follow (only a gesture sets `focusIso`, so a mount never
  // steals focus).
  import { calendarPrimitive } from "@ui-kit/core";
  import type { CivilDate } from "@ui-kit/date";
  import { formatISODate } from "@ui-kit/date";
  import { usePrimitive, partProps } from "./headless.svelte";

  let {
    month = undefined, defaultMonth = undefined, today = undefined,
    weekStartsOn = undefined, showOutsideDays = undefined, fixedWeeks = undefined,
    selected = undefined, isDateDisabled = undefined, disabled = undefined,
    readOnly = undefined, locale = undefined, header = undefined,
    min = undefined, max = undefined, label = undefined, id = undefined,
    onmonthchange = undefined, onselect = undefined,
    onMonthChange = undefined, onSelect = undefined, ...rest
  }: Record<string, unknown> = $props();

  const handle = usePrimitive(calendarPrimitive, () => ({
    month, defaultMonth, today, weekStartsOn, showOutsideDays, fixedWeeks,
    selected, isDateDisabled, disabled, readOnly, locale, header, min, max, label,
    onMonthChange: onMonthChange ?? onmonthchange,
    onSelect: onSelect ?? onselect,
  } as never));

  const api = handle.api as {
    grid(): { weeks: readonly (readonly { date: CivilDate }[])[] };
    months(): readonly { value: number; label: string; disabled?: boolean }[];
    years(): readonly number[];
  };

  let gridNode = $state<HTMLElement | null>(null);

  // Focus follows `focusIso`: only a gesture sets it, so a host re-render
  // does not steal focus, while an arrow key lands on the cell the tab stop
  // moved to.
  $effect(() => {
    handle.revision;
    const focusIso = (handle.state as { focusIso?: string }).focusIso;
    if (focusIso === undefined) {
      return;
    }
    gridNode?.querySelector<HTMLElement>(`[data-date="${focusIso}"]`)?.focus();
  });

  function stateOf(name: string, address?: { index: number }): Record<string, unknown> {
    return (handle.part(name, address)?.state ?? {}) as Record<string, unknown>;
  }

  const root = $derived(handle.part("root"));
  const frame = $derived(handle.part("frame"));
  const headerPart = $derived(handle.part("header"));
  const heading = $derived(handle.part("heading"));
  const monthSelect = $derived(handle.part("month"));
  const yearSelect = $derived(handle.part("year"));
  const weekdays = $derived(handle.part("weekdays"));

  const weeks = $derived.by(() => {
    handle.revision;
    return api.grid().weeks;
  });
  const monthChoices = $derived.by(() => {
    handle.revision;
    return api.months();
  });
  const yearChoices = $derived.by(() => {
    handle.revision;
    return api.years();
  });
</script>

{#snippet grid()}
  {#if weekdays}
    <svelte:element this={weekdays.tag} {...partProps(weekdays)}>
      {#each Array.from({ length: 7 }, (_, i) => i) as index (index)}
        {@const weekday = handle.part("weekday", { index })}
        {#if weekday}<svelte:element this={weekday.tag} {...partProps(weekday)}>{String(stateOf("weekday", { index })["name"] ?? "")}</svelte:element>{/if}
      {/each}
    </svelte:element>
  {/if}
  {#each weeks as week, weekIndex (week[0] ? formatISODate(week[0].date) : "week:" + weekIndex)}
    {@const weekPart = handle.part("week", { index: weekIndex })}
    {@const rowOffset = weeks.slice(0, weekIndex).reduce((total, w) => total + w.length, 0)}
    {#if weekPart}
      <svelte:element this={weekPart.tag} {...partProps(weekPart)}>
        {#each week as cell, position (formatISODate(cell.date))}
          {@const day = handle.part("day", { index: rowOffset + position })}
          {#if day}<svelte:element this={day.tag} {...partProps(day)}>{String(cell.date.day)}</svelte:element>{/if}
        {/each}
      </svelte:element>
    {/if}
  {/each}
{/snippet}

{#snippet gridBody()}
  {@render grid()}
{/snippet}

{#if header === true && frame}
  <svelte:element this={frame.tag} {...partProps(frame, rest)}>
    {#if headerPart}
      <svelte:element this={headerPart.tag} {...partProps(headerPart)}>
        {#if heading}<svelte:element this={heading.tag} {...partProps(heading)}>{String(stateOf("heading")["text"] ?? "")}</svelte:element>{/if}
        {#if monthSelect}
          <svelte:element this={monthSelect.tag} {...partProps(monthSelect)}>
            {#each monthChoices as choice (choice.value)}
              <option value={String(choice.value)} disabled={choice.disabled === true ? true : undefined}>{choice.label}</option>
            {/each}
          </svelte:element>
        {/if}
        {#if yearSelect}
          <svelte:element this={yearSelect.tag} {...partProps(yearSelect)}>
            {#each yearChoices as year (year)}
              <option value={String(year)}>{String(year)}</option>
            {/each}
          </svelte:element>
        {/if}
      </svelte:element>
    {/if}
    {#if root}
      <svelte:element this={root.tag} bind:this={gridNode} {...partProps(root, id !== undefined ? { id } : {})}>{@render gridBody()}</svelte:element>
    {/if}
  </svelte:element>
{:else if root}
  <svelte:element this={root.tag} bind:this={gridNode} {...partProps(root, { ...rest, ...(id !== undefined ? { id } : {}) })}>{@render gridBody()}</svelte:element>
{/if}
