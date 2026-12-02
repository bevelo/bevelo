<script module lang="ts">
  import type { Snippet } from "svelte";
  import type {
    CalendarDayPartState,
    Placement,
    PopupPlacementProps,
    PositionElementOptions,
    PrimitiveDatePickerOptions,
    PrimitiveDatePickerPreset,
  } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `DatePicker`. `value` and `open` are bindable. */
  export interface DatePickerProps
    extends PrimitiveProps<
      PrimitiveDatePickerOptions,
      PopupPlacementProps & {
        /** The panel's side and alignment in one; wins over `side` and `align`. */
        placement?: Placement | undefined;
        /** Gap from the field; wins over `sideOffset`. */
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
        day?: Snippet<[CalendarDayPartState]> | undefined;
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
  import { datePickerPrimitive, positionElement, resolvePlacement } from "@bevelo/core";
  import type { PositionBinding } from "@bevelo/core";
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
    sideOffset,
    alignOffset,
    collisionPadding,
    collisionBoundary,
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
    ...rest
  }: DatePickerProps = $props();

  const resolved = $derived(
    resolvePlacement({
      placement,
      side,
      align,
      offset,
      sideOffset,
      alignOffset,
      collisionPadding,
      collisionBoundary,
      defaultPlacement: "bottom-start",
      defaultOffset: 4,
    }),
  );

  const split = $derived(splitOptions(datePickerPrimitive, rest));
  const valueBound = bound(value);
  const _uid = $props.id();
  const handle = usePrimitive(datePickerPrimitive, () => {
    const reportValue = split.options.onChange ?? split.options.onValueChange;
    const reportOpen = split.options.onOpenChange;
    return {
      ...split.options,
      value: valueBound.option(value),
      defaultValue: value ?? split.options.defaultValue,
      open,
      onChange: (next) => {
        valueBound.reported(next);
        value = next;
        reportValue?.(next);
      },
      onValueChange: undefined,
      onOpenChange: (next) => {
        open = next;
        reportOpen?.(next);
      },
    };
  }, _uid);

  const kernel = handle.api;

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
    return kernel.visibleMonth();
  });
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
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if input}<svelte:element this={input.tag} bind:this={fieldNode} use:bindPartAction={{ handle, name: "input", revision: handle.revision }} {...partProps(input, id !== undefined ? { id } : {})}></svelte:element>{/if}
    {#if clear}<svelte:element this={clear.tag} {...partProps(clear, { "aria-label": clearLabel })}>{#if clearIconPart}<svelte:element this={clearIconPart.tag} {...partProps(clearIconPart)}>{@render content(clearIcon)}</svelte:element>{:else}{@render content(clearIcon)}{/if}</svelte:element>{/if}
    {#if trigger}<svelte:element this={trigger.tag} bind:this={triggerNode} use:bindPartAction={{ handle, name: "trigger", revision: handle.revision }} {...partProps(trigger)}>{#if triggerIconPart}<svelte:element this={triggerIconPart.tag} {...partProps(triggerIconPart)}>{@render content(triggerIcon)}</svelte:element>{:else}{@render content(triggerIcon)}{/if}</svelte:element>{/if}
    {#if hintPart}<svelte:element this={hintPart.tag} {...partProps(hintPart)}>{split.options.hint ?? ""}</svelte:element>{/if}
    {#if panel}
      <svelte:element this={panel.tag} bind:this={panelNode} use:portal {...partProps(panel, { style: "position:fixed;left:0;top:0;" })}>
        {#if nav}
          <svelte:element this={nav.tag} {...partProps(nav)}>
            {#if previous}<svelte:element this={previous.tag} {...partProps(previous, { "aria-label": previousLabel })}>{@render hidden(previousIcon)}</svelte:element>{/if}
            {#if panelHeading}<svelte:element this={panelHeading.tag} {...partProps(panelHeading)}>{headingText}</svelte:element>{/if}
            {#if next}<svelte:element this={next.tag} {...partProps(next, { "aria-label": nextLabel })}>{@render hidden(nextIcon)}</svelte:element>{/if}
          </svelte:element>
        {/if}
        {#if calendarHost}
          <svelte:element this={calendarHost.tag} {...partProps(calendarHost)}>
            {#if panelOpen}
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
