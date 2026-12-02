<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type {
    Placement,
    PopupPlacementProps,
    PositionElementOptions,
    PrimitiveDatePickerOptions,
    PrimitiveDatePickerPreset,
  } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";
  import type { CalendarDayState } from "./calendar.svelte";
  import type { CalendarMode, CalendarWeekdayLabel, DateMatcher, PrimitiveDatePickerApi } from "@bevelo/core";

  /** The kernel api plus the methods that need the elements Svelte owns. */
  export interface DatePickerApi extends PrimitiveDatePickerApi {
    focus(): void;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a day, ISO text or a range tuple
    setValue(next: any): void;
  }

  /** Props for `DatePicker`. `value` and `open` are bindable. */
  export interface DatePickerProps
    extends PrimitiveProps<
      PrimitiveDatePickerOptions,
      PopupPlacementProps & {
        /** The panel's side and alignment in one; wins over `side` and `align`. */
        placement?: Placement | undefined;
        /** Gap from the field. */
        offset?: number | undefined;
        /** The panel's arrow element, read on every position update. */
        arrow?: PositionElementOptions["arrow"];
        /** Distance kept between the arrow and the panel's corners. */
        arrowPadding?: number | undefined;
        /** Extra content at the bottom of the panel. */
        children?: Snippet | undefined;
        /** Renders a preset button's content; the preset's label when left out. */
        preset?: Snippet<[PrimitiveDatePickerPreset]> | undefined;
        /** Renders a calendar day's content; the day number when left out. */
        day?: Snippet<[CalendarDayState]> | undefined;
        /** The previous-month button's content. */
        previousIcon?: string | Snippet | undefined;
        /** The next-month button's content. */
        nextIcon?: string | Snippet | undefined;
        /** The previous-month button's name. */
        previousLabel?: string | undefined;
        /** The next-month button's name. */
        nextLabel?: string | undefined;
        /** The clear button's content. */
        clearIcon?: string | Snippet | undefined;
        /** The clear button's name. */
        clearLabel?: string | undefined;
        /** The panel toggle's content. */
        triggerIcon?: string | Snippet | undefined;
        /** A day (`CivilDate` or ISO text, bindable), or in range mode `[start, end]`. */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a CivilDate, ISO text or a range tuple, following `mode`
        value?: any;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a CivilDate, ISO text or a range tuple, following `mode`
        defaultValue?: any;
        /** Reports the value (text for text values, a tuple in range mode) and why it changed. */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the value follows the shape the host passed
        onChange?: ((value: any, details: { reason: string }) => void) | undefined;
        /** `"range"` holds a start and an end, each with its own field. */
        mode?: CalendarMode | undefined;
        unavailable?: DateMatcher | readonly DateMatcher[] | undefined;
        allowUnavailable?: boolean | undefined;
        deselectable?: boolean | undefined;
        minDays?: number | undefined;
        maxDays?: number | undefined;
        /** Close the panel after a day press (default true). */
        closeOnSelect?: boolean | undefined;
        /** Close the panel on a press outside the picker and its panel (default true). */
        dismissible?: boolean | undefined;
        months?: number | undefined;
        pageBy?: "month" | "page" | undefined;
        monthFormat?: "long" | "short" | "numeric" | undefined;
        weekdayFormat?: "narrow" | "short" | "long" | undefined;
        /** A range's start carrier name (default `name`). */
        startName?: string | undefined;
        /** A range's end carrier name (default `name`). */
        endName?: string | undefined;
        /** The composed picker's hint content; receives `{ example }`. */
        hintContent?: Snippet<[{ example: string }]> | undefined;
        /** The composed panel's heading content. */
        heading?: Snippet<[{ label: string; month: number; year: number }]> | undefined;
        /** The composed panel's weekday header content. */
        weekday?: Snippet<[CalendarWeekdayLabel]> | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `DatePicker` on the headless path: the primitive
  // owns the parse/validate machine and the open graph; the position binding
  // anchors the panel to the field; Svelte owns the elements and the nested
  // calendar. Choosing a date hands focus back to the opener the machine
  // names.
  import {
    calendarSelection,
    datePickerPrimitive,
    datePlaceholder,
    longDateText,
    positionElement,
    resolvePlacement,
    toCivilDate,
  } from "@bevelo/core";
  import type { PositionBinding } from "@bevelo/core";
  import { compare, formatISODate, startOfMonth } from "@bevelo/date";
  import type { CivilDate } from "@bevelo/date";
  import { onDestroy } from "svelte";
  import { usePrimitive, partProps, portal, bindPartAction, splitOptions } from "./headless.svelte.js";
  import { bound } from "./bound.svelte.js";
  import Calendar from "./calendar.svelte";

  const NO_PRESETS: readonly PrimitiveDatePickerPreset[] = [];

  let {
    value = $bindable(),
    open = $bindable(),
    id,
    placement,
    offset,
    side,
    align,
    alignOffset,
    padding,
    boundary,
    arrow,
    arrowPadding,
    children,
    preset,
    day,
    previousIcon = "‹",
    nextIcon = "›",
    previousLabel = "Previous month",
    nextLabel = "Next month",
    clearIcon = "×",
    clearLabel = "Clear date",
    triggerIcon = "▾",
    defaultValue,
    onChange,
    mode,
    unavailable,
    allowUnavailable = false,
    deselectable = false,
    minDays,
    maxDays,
    closeOnSelect = true,
    dismissible = true,
    months,
    pageBy,
    monthFormat,
    weekdayFormat,
    startName,
    endName,
    hintContent,
    heading,
    weekday,
    ...rest
  }: DatePickerProps = $props();

  // The composed picker: a range, the selection rules, several months, the
  // formats or the hint/heading/weekday snippets route the panel through the
  // composed `Calendar`, whose selection rules and marks the picker reuses.
  const composed = $derived(
    mode !== undefined ||
      unavailable !== undefined ||
      deselectable ||
      minDays !== undefined ||
      maxDays !== undefined ||
      !closeOnSelect ||
      months !== undefined ||
      monthFormat !== undefined ||
      weekdayFormat !== undefined ||
      hintContent !== undefined ||
      heading !== undefined ||
      weekday !== undefined ||
      typeof value === "string" ||
      typeof defaultValue === "string" ||
      Array.isArray(value) ||
      Array.isArray(defaultValue),
  );
  const range = $derived(mode === "range");
  const textMode = $derived(typeof value === "string" || value === null || typeof defaultValue === "string");
  const isoOf = (date: CivilDate | undefined): string => (date === undefined ? "" : formatISODate(date));
  const pairOf = (input: unknown) => {
    const selection = calendarSelection(input as never, "range");
    return { start: toCivilDate(selection.start), end: toCivilDate(selection.end) };
  };
  let ownRange = $state.raw(pairOf(defaultValue));
  const pair = $derived(range && value !== undefined ? pairOf(value) : ownRange);
  let startText = $state(isoOf(pairOf(value ?? defaultValue).start));
  let endText = $state(isoOf(pairOf(value ?? defaultValue).end));
  let visible = $state.raw<CivilDate | undefined>(undefined);
  let reason = "change";
  function report(next: unknown, why: string): void {
    if (onChange === undefined) return;
    if (onChange.length >= 2) onChange(next, { reason: why });
    else (onChange as (value: unknown) => void)(next);
  }
  function emitRange(start: CivilDate | undefined, end: CivilDate | undefined, why: string): void {
    if (value === undefined) ownRange = { start, end };
    startText = isoOf(start);
    endText = isoOf(end);
    report(start && end ? [isoOf(start), isoOf(end)] : start ? [isoOf(start)] : null, why);
  }

  const resolved = $derived(
    resolvePlacement({
      placement,
      side,
      align,
      offset,
      alignOffset,
      padding,
      boundary,
      defaultPlacement: "bottom-start",
      defaultOffset: 4,
    }),
  );

  const split = $derived(splitOptions(datePickerPrimitive, rest));
  const valueBound = bound(value);
  const _uid = $props.id();
  const handle = usePrimitive(datePickerPrimitive, () => {
    const reportValue = split.options.onChange;
    const reportOpen = split.options.onOpenChange;
    const civil = (input: unknown): CivilDate | undefined =>
      range ? pairOf(input).start : toCivilDate(input as CivilDate | string | null | undefined);
    return {
      ...split.options,
      min: toCivilDate(split.options.min as never),
      max: toCivilDate(split.options.max as never),
      today: toCivilDate(split.options.today as never),
      name: range ? "" : split.options.name,
      value: range ? pair.start : valueBound.option(civil(value)),
      defaultValue: range ? pair.start : (civil(value) ?? civil(defaultValue)),
      open,
      onChange: (next) => {
        if (range) return;
        valueBound.reported(next);
        const reported = textMode ? (next === undefined ? null : formatISODate(next)) : next;
        if (value !== undefined || reportValue === undefined) value = reported;
        const why = reason;
        reason = "change";
        report(reported, why);
        void reportValue;
      },
      onOpenChange: (next) => {
        open = next;
        reportOpen?.(next);
      },
    };
  }, _uid);

  const kernel = handle.api;

  function calendarChange(next: unknown, details: { reason: string }): void {
    if (details.reason !== "day-press") return;
    if (range) {
      const [start, end] = ((next ?? []) as readonly string[]).map((day) => toCivilDate(day));
      kernel.setText(isoOf(start));
      emitRange(start, end, "day-press");
      if (end !== undefined && closeOnSelect) {
        kernel.close();
        fieldNode?.focus();
      }
      return;
    }
    reason = "day-press";
    const day = toCivilDate(next as string | undefined);
    if (day === undefined) {
      kernel.clearDate();
      if (closeOnSelect) kernel.close();
      return;
    }
    if (closeOnSelect) kernel.choose(day);
    else {
      kernel.setText(formatISODate(day));
      kernel.commitField();
    }
    visible = startOfMonth(day);
  }

  function commitText(end: boolean): void {
    const parsed = toCivilDate(end ? endText : startText);
    const { start: s, end: e } = pair;
    if (parsed !== undefined) {
      if (end) {
        if (s && compare(parsed, s) < 0) emitRange(parsed, s, "input");
        else emitRange(s, parsed, "input");
      } else {
        if (e && compare(parsed, e) > 0) emitRange(e, parsed, "input");
        else emitRange(parsed, e, "input");
        visible = startOfMonth(parsed);
      }
    } else if ((end ? endText : startText).trim() === "") {
      if (end) emitRange(s, undefined, "input");
      else emitRange(undefined, e, "input");
    }
  }

  function rangeKey(event: KeyboardEvent, end: boolean): void {
    if (event.key === "Enter") {
      event.preventDefault();
      commitText(end);
      kernel.open();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      kernel.open();
    } else if (event.key === "Escape") {
      event.preventDefault();
      kernel.close();
    }
  }

  /** The picker's api: the kernel's, plus `focus` and `setValue`. */
  export function api(): DatePickerApi {
    return {
      ...kernel,
      close: () => {
        kernel.close();
        fieldNode?.focus();
      },
      focus: () => fieldNode?.focus(),
      setValue: (next) => {
        if (range) {
          const { start, end } = pairOf(next);
          kernel.setText(isoOf(start));
          emitRange(start, end, "imperative");
          if (start) visible = startOfMonth(start);
          return;
        }
        reason = "imperative";
        const day = toCivilDate(next);
        if (day !== undefined) {
          kernel.choose(day);
          visible = startOfMonth(day);
        } else kernel.clearDate();
      },
    };
  }

  let rootNode = $state<HTMLElement | null>(null);
  $effect(() => {
    handle.revision;
    if ((handle.state as { open?: boolean }).open !== true || !dismissible) return;
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (rootNode?.contains(target) || panelNode?.contains(target)) return;
      kernel.close();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  });

  let fieldNode = $state<HTMLElement | null>(null);
  let triggerNode = $state<HTMLElement | null>(null);
  let panelNode = $state<HTMLElement | null>(null);

  let binding: PositionBinding | null = null;
  $effect(() => {
    handle.revision;
    const shown = (handle.state as { open?: boolean }).open === true;
    const anchor = fieldNode ?? triggerNode;
    binding?.destroy();
    binding = null;
    if (!shown || panelNode === null || anchor === null) {
      return;
    }
    binding = positionElement(anchor, panelNode, {
      placement: resolved.placement,
      offset: resolved.offset,
      alignOffset,
      padding: resolved.padding,
      boundary: resolved.boundary,
      arrow,
      arrowPadding,
    });
  });

  onDestroy(() => {
    binding?.destroy();
    binding = null;
    panelNode?.remove();
  });

  const root = $derived(handle.part("root"));
  const input = $derived(handle.part("input"));
  const clear = $derived(handle.part("clear"));
  const clearIconPart = $derived(handle.part("clear-icon"));
  const trigger = $derived(handle.part("trigger"));
  const triggerIconPart = $derived(handle.part("trigger-icon"));
  const hintPart = $derived(handle.part("hint"));
  const previous = $derived(handle.part("previous"));
  const next = $derived(handle.part("next"));
  const panelHeading = $derived(handle.part("panel-heading"));
  const nav = $derived(handle.part("panel-nav"));
  const calendarHost = $derived(handle.part("calendar-host"));
  const panel = $derived(handle.part("panel"));
  const panelContent = $derived(handle.part("panel-content"));
  const carrier = $derived(handle.part("carrier"));

  const pickerState = $derived(handle.state as { open?: boolean });
  const panelOpen = $derived(pickerState.open === true);
  const selectedValue = $derived.by(() => {
    handle.revision;
    return kernel.value();
  });
  const visibleMonth = $derived.by(() => {
    handle.revision;
    return composed && visible !== undefined ? visible : kernel.visibleMonth();
  });
  const calendarValue = $derived(
    range ? [isoOf(pair.start), isoOf(pair.end)].filter(Boolean) : selectedValue === undefined ? [] : formatISODate(selectedValue),
  );
  const hintValue = $derived(range ? pair.start : selectedValue);
  const hintExample = $derived((split.options.hint as string | undefined) || datePlaceholder((split.options.locale as string | undefined) ?? "en-US"));
  const presetList = $derived(split.options.presets ?? NO_PRESETS);
  const headingText = $derived(String((panelHeading?.state as { text?: unknown } | undefined)?.text ?? ""));
</script>

{#snippet content(glyph: string | Snippet)}
  {#if typeof glyph === "function"}{@render glyph()}{:else}{glyph}{/if}
{/snippet}

{#snippet hidden(glyph: string | Snippet)}
  {#if typeof glyph === "function"}{@render glyph()}{:else}<span aria-hidden="true">{glyph}</span>{/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} bind:this={rootNode} {...partProps(root, split.attrs)}>
    {#if range}
      <input
        type="text"
        inputmode="numeric"
        autocomplete="off"
        data-slot="date-picker-input"
        aria-haspopup="dialog"
        aria-expanded={panelOpen ? "true" : "false"}
        placeholder={datePlaceholder((split.options.locale as string | undefined) ?? "en-US")}
        {id}
        bind:this={fieldNode}
        bind:value={startText}
        onkeydown={(event) => rangeKey(event, false)}
        onblur={() => commitText(false)}
      />
      <input
        type="text"
        inputmode="numeric"
        autocomplete="off"
        data-slot="date-picker-input"
        data-end=""
        aria-haspopup="dialog"
        aria-expanded={panelOpen ? "true" : "false"}
        placeholder={datePlaceholder((split.options.locale as string | undefined) ?? "en-US")}
        bind:value={endText}
        onkeydown={(event) => rangeKey(event, true)}
        onblur={() => commitText(true)}
      />
      {#if (startName ?? split.options.name) }<input type="hidden" name={startName ?? split.options.name} required={split.options.required === true || undefined} value={isoOf(pair.start)} />{/if}
      {#if (endName ?? split.options.name) }<input type="hidden" name={endName ?? split.options.name} required={split.options.required === true || undefined} value={isoOf(pair.end)} />{/if}
    {:else if input}<svelte:element this={input.tag} bind:this={fieldNode} use:bindPartAction={{ handle, name: "input", revision: handle.revision }} {...partProps(input, id !== undefined ? { id } : {})}></svelte:element>{/if}
    {#if clear}<svelte:element this={clear.tag} {...partProps(clear, { "aria-label": clearLabel })}>{#if clearIconPart}<svelte:element this={clearIconPart.tag} {...partProps(clearIconPart)}>{@render content(clearIcon)}</svelte:element>{:else}{@render content(clearIcon)}{/if}</svelte:element>{/if}
    {#if trigger}<svelte:element this={trigger.tag} bind:this={triggerNode} use:bindPartAction={{ handle, name: "trigger", revision: handle.revision }} {...partProps(trigger)}>{#if triggerIconPart}<svelte:element this={triggerIconPart.tag} {...partProps(triggerIconPart)}>{@render content(triggerIcon)}</svelte:element>{:else}{@render content(triggerIcon)}{/if}</svelte:element>{/if}
    {#if composed}
      <span data-part="hint" data-slot="date-picker-hint" data-placeholder={hintValue === undefined && !split.options.hint ? "" : undefined}
        >{#if hintContent}{@render hintContent({ example: hintExample })}{:else if hintValue !== undefined}{longDateText(hintValue, (split.options.locale as string | undefined) ?? "en-US")}{:else}{hintExample}{/if}</span
      >
    {:else if hintPart}<svelte:element this={hintPart.tag} {...partProps(hintPart)}>{split.options.hint ?? ""}</svelte:element>{/if}
    {#if panel}
      <svelte:element this={panel.tag} bind:this={panelNode} use:portal {...partProps(panel, { style: "position:fixed;left:0;top:0;" })}>
        {#if nav && !composed}
          <svelte:element this={nav.tag} {...partProps(nav)}>
            {#if previous}<svelte:element this={previous.tag} {...partProps(previous, { "aria-label": previousLabel })}>{@render hidden(previousIcon)}</svelte:element>{/if}
            {#if panelHeading}<svelte:element this={panelHeading.tag} {...partProps(panelHeading)}>{headingText}</svelte:element>{/if}
            {#if next}<svelte:element this={next.tag} {...partProps(next, { "aria-label": nextLabel })}>{@render hidden(nextIcon)}</svelte:element>{/if}
          </svelte:element>
        {/if}
        {#if calendarHost}
          <svelte:element this={calendarHost.tag} {...partProps(calendarHost)}>
            {#if panelOpen && composed}
              <Calendar
                mode={range ? "range" : "single"}
                value={calendarValue}
                onChange={calendarChange}
                month={visibleMonth}
                onMonthChange={(next: CivilDate) => (visible = startOfMonth(next))}
                weekStartsOn={split.options.weekStartsOn}
                locale={split.options.locale}
                label={kernel.calendarLabel()}
                isDateDisabled={(date: CivilDate) => kernel.calendarDisabled(date)}
                today={toCivilDate(split.options.today as never)}
                {unavailable}
                {allowUnavailable}
                {deselectable}
                {minDays}
                {maxDays}
                {months}
                {pageBy}
                {monthFormat}
                {weekdayFormat}
                {heading}
                {weekday}
                {day}
              />
            {:else if panelOpen}
              <Calendar
                month={visibleMonth}
                weekStartsOn={split.options.weekStartsOn}
                locale={split.options.locale}
                label={kernel.calendarLabel()}
                isDateDisabled={(date: CivilDate) => kernel.calendarDisabled(date)}
                onSelect={(date: CivilDate) => kernel.choose(date)}
                selected={selectedValue}
                today={split.options.today}
                {day}
              />
            {/if}
          </svelte:element>
        {/if}
        {#each presetList as entry, index ("preset:" + entry.label + ":" + entry.value.year + "-" + entry.value.month + "-" + entry.value.day)}
          {@const presetPart = handle.part("preset", { index })}
          {#if presetPart}<svelte:element this={presetPart.tag} {...partProps(presetPart)}>{#if preset}{@render preset(entry)}{:else}{entry.label}{/if}</svelte:element>{/if}
        {/each}
        {#if panelContent}<svelte:element this={panelContent.tag} {...partProps(panelContent)}>{#if children}{@render children()}{/if}</svelte:element>{/if}
      </svelte:element>
    {/if}
    {#if carrier}<svelte:element this={carrier.tag} {...partProps(carrier)}></svelte:element>{/if}
  </svelte:element>
{/if}
