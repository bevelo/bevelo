<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type {
    CalendarDayPartState,
    CalendarMode,
    CalendarValueInput,
    CalendarWeekdayLabel,
    DateMatcher,
    PrimitiveCalendarApi,
    PrimitiveCalendarOptions,
  } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** What the `day` snippet receives: the cell's state plus the selection's marks. */
  export interface CalendarDayState extends CalendarDayPartState {
    readonly label: string;
    readonly unavailable: boolean;
    readonly rangeStart: boolean;
    readonly rangeMiddle: boolean;
    readonly rangeEnd: boolean;
  }

  /** The kernel api plus value and month control. */
  export interface CalendarControllerApi extends PrimitiveCalendarApi {
    setValue(next: CalendarValueInput): void;
    focus(target: { year: number; month: number; day: number } | string): void;
    setMonth(target: { year: number; month: number; day: number } | string): void;
  }

  /** Props for `Calendar`. `selected`, `month` and `value` are bindable. */
  export interface CalendarProps
    extends PrimitiveProps<
      PrimitiveCalendarOptions,
      {
        /** Renders a day's content inside its cell; the day number when left out. */
        day?: Snippet<[CalendarDayState]> | undefined;
        /** The composed calendar's heading content; receives `{ label, month, year }`. */
        heading?: Snippet<[{ label: string; month: number; year: number }]> | undefined;
        /** The composed calendar's weekday header content. */
        weekday?: Snippet<[CalendarWeekdayLabel]> | undefined;
        /** The header's previous-month button content. */
        previousIcon?: string | Snippet | undefined;
        /** The header's next-month button content. */
        nextIcon?: string | Snippet | undefined;
        /** The header's previous-month button name. */
        previousLabel?: string | undefined;
        /** The header's next-month button name. */
        nextLabel?: string | undefined;
        /** How the value holds days: one, a start/end range, or a set. */
        mode?: CalendarMode | undefined;
        /** The selection (bindable): ISO text, an ISO list, or a range pair. */
        value?: CalendarValueInput;
        defaultValue?: CalendarValueInput;
        /** Reports the selection and why it changed. */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ISO text, an ISO list or undefined, following `mode`
        onChange?: ((value: any, details: { reason: string }) => void) | undefined;
        /** Days that cannot be chosen and that a range cannot span. */
        unavailable?: DateMatcher | readonly DateMatcher[] | undefined;
        allowUnavailable?: boolean | undefined;
        /** Single mode: pressing the selected day clears it. */
        deselectable?: boolean | undefined;
        minDays?: number | undefined;
        maxDays?: number | undefined;
        /** How many months show side by side. */
        months?: number | undefined;
        /** `"page"` steps by all shown months. */
        pageBy?: "month" | "page" | undefined;
        monthFormat?: "long" | "short" | "numeric" | undefined;
        weekdayFormat?: "narrow" | "short" | "long" | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Calendar` on the headless path: the primitive owns
  // the month machine, the grid math and the tab stop; Svelte owns the cells
  // and the focus follow (only a gesture sets `focusIso`, so a mount never
  // steals focus).
  //
  // A `mode`, a value, `unavailable` days, `months`, the formats, the
  // selection rules or a `heading`/`weekday` snippet switch to the composed
  // calendar: previous, heading and next, then one grid per shown month, over a
  // selection checked by `selectCalendarDay`. The `day`, `heading` and
  // `weekday` snippets are its custom rendering.
  import {
    calendarDayMarks,
    calendarHeadingText,
    calendarMonthWeeks,
    calendarPrimitive,
    calendarSelection,
    calendarStepBounds,
    calendarWeekdayLabels,
    matchesDate,
    selectCalendarDay,
    toCivilDate,
  } from "@bevelo/core";
  import { addMonths, formatISODate, startOfMonth } from "@bevelo/date";
  import type { CivilDate } from "@bevelo/date";
  import { usePrimitive, partProps, bindPartAction, splitOptions } from "./headless.svelte.js";

  let {
    selected = $bindable(),
    month = $bindable(),
    value = $bindable(),
    defaultValue,
    onChange,
    mode,
    unavailable,
    allowUnavailable = false,
    deselectable = false,
    minDays,
    maxDays,
    months,
    pageBy = "month",
    monthFormat,
    weekdayFormat,
    day,
    heading: headingSnippet,
    weekday: weekdaySnippet,
    previousIcon = "‹",
    nextIcon = "›",
    previousLabel = "Previous month",
    nextLabel = "Next month",
    id,
    ...rest
  }: CalendarProps = $props();

  const composed = $derived(
    mode !== undefined ||
      value !== undefined ||
      defaultValue !== undefined ||
      unavailable !== undefined ||
      months !== undefined ||
      monthFormat !== undefined ||
      weekdayFormat !== undefined ||
      deselectable ||
      minDays !== undefined ||
      maxDays !== undefined ||
      headingSnippet !== undefined ||
      weekdaySnippet !== undefined,
  );
  const selectionMode = $derived<CalendarMode>(mode ?? "single");
  let own = $state.raw<CalendarValueInput>(defaultValue);
  let hovered = $state<string | undefined>(undefined);
  const selection = $derived(calendarSelection(value !== undefined ? value : own, selectionMode));
  let committed: CalendarValueInput = defaultValue;

  function emitValue(next: CalendarValueInput, reason: string): void {
    if (value === undefined) own = next;
    else value = next;
    const after = calendarSelection(next, selectionMode);
    if (selectionMode !== "range" || after.start === undefined || after.end !== undefined) committed = next;
    onChange?.(next, { reason });
  }
  const isUnavailable = (date: CivilDate): boolean => matchesDate(date, unavailable);

  const split = $derived(splitOptions(calendarPrimitive, rest));
  const _uid = $props.id();
  const initialPrimary = selection.primary;
  const handle = usePrimitive(calendarPrimitive, () => {
    const reportSelect = split.options.onSelect;
    const reportMonth = split.options.onMonthChange;
    return {
      ...split.options,
      ...(composed
        ? {
            selected: selectionMode === "single" ? selection.primary : undefined,
            defaultMonth: split.options.defaultMonth ?? initialPrimary,
            header: true,
          }
        : { selected }),
      month,
      onSelect: (date) => {
        if (composed) {
          if (split.options.disabled === true || split.options.readOnly === true) return;
          const outcome = selectCalendarDay(selection, date, {
            mode: selectionMode,
            deselectable,
            allowUnavailable,
            minDays,
            maxDays,
            isUnavailable,
            isDisabled: (d) => handle.api.isDisabled(d),
          });
          if (outcome === undefined) return;
          hovered = undefined;
          reportSelect?.(date);
          emitValue(outcome.value, "day-press");
          return;
        }
        selected = date;
        reportSelect?.(date);
      },
      onMonthChange: (next) => {
        month = next;
        reportMonth?.(next);
      },
    };
  }, _uid);

  /** The calendar's api: the kernel's, plus `setValue`, `focus` and `setMonth`. */
  export function api(): CalendarControllerApi {
    const kernel = handle.api;
    return {
      ...kernel,
      setValue: (next) => emitValue(next, "imperative"),
      focus: (target) => {
        const date = toCivilDate(target);
        if (date === undefined) return;
        kernel.pickMonth(startOfMonth(date));
        kernel.moveTo(date);
      },
      setMonth: (target) => {
        const date = toCivilDate(target);
        if (date !== undefined) kernel.pickMonth(startOfMonth(date));
      },
    };
  }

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

  const locale = $derived((split.options.locale as string | undefined) ?? "en-US");
  const weekStart = $derived((split.options.weekStartsOn as number | undefined) ?? 0);
  const count = $derived(Math.max(1, Math.floor(months ?? 1) || 1));
  const shown = $derived.by(() => {
    handle.revision;
    return startOfMonth(handle.api.month());
  });
  const bounds = $derived(
    calendarStepBounds({
      month: shown,
      months: count,
      min: split.options.min,
      max: split.options.max,
      disabled: split.options.disabled === true,
    }),
  );
  const weekdayLabels = $derived(calendarWeekdayLabels(locale, weekStart, weekdayFormat ?? "short"));
  const headingLabel = $derived(calendarHeadingText(shown, count, locale, monthFormat ?? "long"));
  const stepSize = $derived(pageBy === "page" ? count : 1);
  const today = $derived(split.options.today);

  function marksOf(date: CivilDate) {
    const iso = formatISODate(date);
    const marks = calendarDayMarks(iso, selection, selectionMode, hovered);
    const isToday = today !== undefined && formatISODate(today) === iso;
    return {
      marks,
      unavailable: isUnavailable(date),
      today: isToday,
      attrs: {
        "data-selected": marks.selected ? "" : undefined,
        "aria-selected": marks.selected ? "true" : undefined,
        "data-range-start": marks.rangeStart ? "" : undefined,
        "data-range-end": marks.rangeEnd ? "" : undefined,
        "data-in-range": marks.rangeMiddle ? "" : undefined,
        "data-range-middle": marks.rangeMiddle ? "" : undefined,
        "data-unavailable": isUnavailable(date) ? "" : undefined,
        "data-today": isToday ? "" : undefined,
        "aria-current": isToday ? "date" : undefined,
        onmouseenter: () => hover(date),
        onfocus: () => hover(date),
      } as Record<string, unknown>,
    };
  }
  function hover(date: CivilDate): void {
    if (selectionMode !== "range") return;
    const blocked = handle.api.isDisabled(date) || (!allowUnavailable && isUnavailable(date));
    hovered = blocked ? undefined : formatISODate(date);
  }
  function dayState(date: CivilDate, outside: boolean, focused: boolean) {
    const info = marksOf(date);
    return {
      date,
      iso: formatISODate(date),
      day: date.day,
      label: String(date.day),
      outside,
      today: info.today,
      selected: info.marks.selected,
      disabled: handle.api.isDisabled(date),
      focused,
      tabStop: focused,
      unavailable: info.unavailable,
      rangeStart: info.marks.rangeStart,
      rangeMiddle: info.marks.rangeMiddle,
      rangeEnd: info.marks.rangeEnd,
    } satisfies CalendarDayState;
  }
  function onRootKeydown(event: KeyboardEvent): void {
    if (event.key !== "Escape" || selectionMode !== "range" || selection.start === undefined || selection.end !== undefined) {
      return;
    }
    event.preventDefault();
    hovered = undefined;
    emitValue(committed, "escape");
  }
</script>

{#snippet glyph(content: string | Snippet)}
  {#if typeof content === "function"}{@render content()}{:else}<span aria-hidden="true">{content}</span>{/if}
{/snippet}

{#snippet grid()}
  {#if weekdays}
    <svelte:element this={weekdays.tag} {...partProps(weekdays)}>
      {#each Array.from({ length: 7 }, (_, i) => i) as index (index)}
        {@const weekday = handle.part("weekday", { index })}
        {#if weekday}<svelte:element this={weekday.tag} {...partProps(weekday)}>{#if composed}{@const label = weekdayLabels[index]!}{#if weekdaySnippet}{@render weekdaySnippet(label)}{:else}<abbr title={label.name}>{label.label}</abbr>{/if}{:else}{textOf("weekday", "name", { index })}{/if}</svelte:element>{/if}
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
          {#if dayPart}
            {@const partState = dayPart.state as unknown as CalendarDayPartState}
            {#if composed}
              {@const state = dayState(cell.date, partState.outside, partState.focused)}
              <svelte:element this={dayPart.tag} {...partProps(dayPart, marksOf(cell.date).attrs)}>{#if day}{@render day(state)}{:else}{String(cell.date.day)}{/if}</svelte:element>
            {:else}
              <svelte:element this={dayPart.tag} {...partProps(dayPart)}>{#if day}{@render day({ ...partState, label: String(cell.date.day), unavailable: false, rangeStart: false, rangeMiddle: false, rangeEnd: false })}{:else}{String(cell.date.day)}{/if}</svelte:element>
            {/if}
          {/if}
        {/each}
      </svelte:element>
    {/if}
  {/each}
{/snippet}

{#snippet offsetGrid(offset: number)}
  {@const target = addMonths(shown, offset)}
  <div role="grid" aria-label={calendarHeadingText(target, 1, locale)} data-part="grid" data-slot="calendar-grid">
    <div role="row" data-part="weekdays">
      {#each weekdayLabels as label (label.weekday)}
        <div role="columnheader" data-part="weekday">{#if weekdaySnippet}{@render weekdaySnippet(label)}{:else}<abbr title={label.name}>{label.label}</abbr>{/if}</div>
      {/each}
    </div>
    {#each calendarMonthWeeks(target, weekStart) as row (row[0]!.iso)}
      <div role="row" data-part="week">
        {#each row as cell (cell.iso)}
          {@const disabledDay = handle.api.isDisabled(cell.date)}
          <div
            role="gridcell"
            tabindex="-1"
            data-part="day"
            data-slot="calendar-day"
            data-date={cell.iso}
            data-outside={cell.inMonth ? undefined : ""}
            data-disabled={disabledDay ? "" : undefined}
            aria-disabled={disabledDay ? "true" : undefined}
            {...marksOf(cell.date).attrs}
            onclick={() => handle.api.select(cell.date)}
          >{#if day}{@render day(dayState(cell.date, !cell.inMonth, false))}{:else}{String(cell.date.day)}{/if}</div>
        {/each}
      </div>
    {/each}
  </div>
{/snippet}

{#if composed}
  <div
    data-slot="calendar"
    data-disabled={split.options.disabled === true ? "" : undefined}
    {...split.attrs}
    onkeydown={onRootKeydown}
    onmouseleave={() => {
      if (selectionMode === "range") hovered = undefined;
    }}
    role="presentation"
  >
    <div data-slot="row">
      <button
        type="button"
        aria-label={previousLabel}
        data-part="previous"
        data-slot="calendar-previous"
        disabled={!bounds.backward || undefined}
        onclick={() => handle.api.pickMonth(addMonths(shown, -stepSize))}>{@render glyph(previousIcon)}</button
      >
      {#if heading}<svelte:element this="h2" {...partProps(heading)}>{#if headingSnippet}{@render headingSnippet({ label: headingLabel, month: shown.month, year: shown.year })}{:else}{headingLabel}{/if}</svelte:element>{/if}
      <button
        type="button"
        aria-label={nextLabel}
        data-part="next"
        data-slot="calendar-next"
        disabled={!bounds.forward || undefined}
        onclick={() => handle.api.pickMonth(addMonths(shown, stepSize))}>{@render glyph(nextIcon)}</button
      >
    </div>
    <div data-slot="row">
      {#if root}
        <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, rootAttrs)}>{@render grid()}</svelte:element>
      {/if}
      {#each Array.from({ length: count - 1 }, (_, i) => i + 1) as offset (offset)}
        {@render offsetGrid(offset)}
      {/each}
    </div>
  </div>
{:else if frame}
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
