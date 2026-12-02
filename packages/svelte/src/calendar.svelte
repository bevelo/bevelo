<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { CalendarDayPartState, PrimitiveCalendarOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Calendar`. `selected` and `month` are bindable. */
  export interface CalendarProps
    extends PrimitiveProps<
      PrimitiveCalendarOptions,
      {
        /** Renders a day's content inside its cell; the day number when left out. */
        day?: Snippet<[CalendarDayPartState]> | undefined;
        /** The header's previous-month button content. */
        previousIcon?: string | Snippet | undefined;
        /** The header's next-month button content. */
        nextIcon?: string | Snippet | undefined;
        /** The header's previous-month button name. */
        previousLabel?: string | undefined;
        /** The header's next-month button name. */
        nextLabel?: string | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Calendar` on the headless path: the primitive owns
  // the month machine, the grid math and the tab stop; Svelte owns the cells
  // and the focus follow (only a gesture sets `focusIso`, so a mount never
  // steals focus).
  import { calendarPrimitive } from "@bevelo/core";
  import { formatISODate } from "@bevelo/date";
  import { usePrimitive, partProps, bindPartAction, splitOptions } from "./headless.svelte.js";

  let {
    selected = $bindable(),
    month = $bindable(),
    day,
    previousIcon = "‹",
    nextIcon = "›",
    previousLabel = "Previous month",
    nextLabel = "Next month",
    id,
    ...rest
  }: CalendarProps = $props();

  const split = $derived(splitOptions(calendarPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(calendarPrimitive, () => {
    const reportSelect = split.options.onSelect;
    const reportMonth = split.options.onMonthChange;
    return {
      ...split.options,
      selected,
      month,
      onSelect: (date) => {
        selected = date;
        reportSelect?.(date);
      },
      onMonthChange: (next) => {
        month = next;
        reportMonth?.(next);
      },
    };
  }, _uid);

  function textOf(name: string, key: string, address?: { index: number }): string {
    const state = handle.part(name, address)?.state as Record<string, unknown> | undefined;
    return String(state?.[key] ?? "");
  }

  const root = $derived(handle.part("root"));
  const frame = $derived(handle.part("frame"));
  const headerPart = $derived(handle.part("header"));
  const previous = $derived(handle.part("previous"));
  const next = $derived(handle.part("next"));
  const heading = $derived(handle.part("heading"));
  const monthSelect = $derived(handle.part("month"));
  const yearSelect = $derived(handle.part("year"));
  const weekdays = $derived(handle.part("weekdays"));
  const rootAttrs = $derived(id !== undefined ? { id } : {});

  const weeks = $derived.by(() => {
    handle.revision;
    return handle.api.grid().weeks;
  });
  const monthChoices = $derived.by(() => {
    handle.revision;
    return handle.api.months();
  });
  const yearChoices = $derived.by(() => {
    handle.revision;
    return handle.api.years();
  });
</script>

{#snippet glyph(content: string | Snippet)}
  {#if typeof content === "function"}{@render content()}{:else}<span aria-hidden="true">{content}</span>{/if}
{/snippet}

{#snippet grid()}
  {#if weekdays}
    <svelte:element this={weekdays.tag} {...partProps(weekdays)}>
      {#each Array.from({ length: 7 }, (_, i) => i) as index (index)}
        {@const weekday = handle.part("weekday", { index })}
        {#if weekday}<svelte:element this={weekday.tag} {...partProps(weekday)}>{textOf("weekday", "name", { index })}</svelte:element>{/if}
      {/each}
    </svelte:element>
  {/if}
  {#each weeks as week, weekIndex (week[0] ? formatISODate(week[0].date) : "week:" + weekIndex)}
    {@const weekPart = handle.part("week", { index: weekIndex })}
    {@const rowOffset = weeks.slice(0, weekIndex).reduce((total, w) => total + w.length, 0)}
    {#if weekPart}
      <svelte:element this={weekPart.tag} {...partProps(weekPart)}>
        {#each week as cell, position (formatISODate(cell.date))}
          {@const dayPart = handle.part("day", { index: rowOffset + position })}
          {#if dayPart}<svelte:element this={dayPart.tag} {...partProps(dayPart)}>{#if day}{@render day(dayPart.state as unknown as CalendarDayPartState)}{:else}{String(cell.date.day)}{/if}</svelte:element>{/if}
        {/each}
      </svelte:element>
    {/if}
  {/each}
{/snippet}

{#if frame}
  <svelte:element this={frame.tag} {...partProps(frame, split.attrs)}>
    {#if headerPart}
      <svelte:element this={headerPart.tag} {...partProps(headerPart)}>
        {#if previous}<svelte:element this={previous.tag} {...partProps(previous, { "aria-label": previousLabel })}>{@render glyph(previousIcon)}</svelte:element>{/if}
        {#if heading}<svelte:element this={heading.tag} {...partProps(heading)}>{textOf("heading", "text")}</svelte:element>{/if}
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
        {#if next}<svelte:element this={next.tag} {...partProps(next, { "aria-label": nextLabel })}>{@render glyph(nextIcon)}</svelte:element>{/if}
      </svelte:element>
    {/if}
    {#if root}
      <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, rootAttrs)}>{@render grid()}</svelte:element>
    {/if}
  </svelte:element>
{:else if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, { ...split.attrs, ...rootAttrs })}>{@render grid()}</svelte:element>
{/if}
