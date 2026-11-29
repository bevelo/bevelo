<script lang="ts">
  // The Svelte adapter for `DatePicker` on the headless path: the primitive
  // owns the parse/validate machine and the open graph; the position binding
  // anchors the panel to the field; Svelte owns the elements and the nested
  // calendar. Choosing a date hands focus back to the opener the machine
  // names.
  import { datePickerPrimitive, resolvePlacement } from "@ui-kit/core";
  import { positionElement } from "@ui-kit/core";
  import type { CivilDate } from "@ui-kit/date";
  import { onDestroy, type Snippet } from "svelte";
  import { usePrimitive, partProps, portal } from "./headless.svelte";
  import Calendar from "./calendar.svelte";

  const NO_PRESETS: readonly { label: string; value: CivilDate }[] = [];

  let {
    value = undefined, defaultValue = undefined, min = undefined, max = undefined,
    today = undefined, isDateDisabled = undefined, open = undefined,
    disabled = undefined, readOnly = undefined, name = undefined, required = undefined,
    label = undefined, locale = undefined, weekStartsOn = undefined,
    hint = undefined, clearable = undefined, presets = NO_PRESETS,
    defaultOpen = undefined, id = undefined,
    placement = undefined, offset = undefined, side = undefined, align = undefined,
    sideOffset = undefined, alignOffset = undefined, collisionPadding = undefined,
    collisionBoundary = undefined, arrow = undefined, arrowPadding = undefined,
    children = undefined,
    onchange = undefined, onvaluechange = undefined, onopenchange = undefined,
    onChange = undefined, onValueChange = undefined, onOpenChange = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const resolved = $derived(
    resolvePlacement({
      placement: placement as never,
      side: side as never,
      align: align as never,
      offset: offset as number | undefined,
      sideOffset: sideOffset as number | undefined,
      alignOffset: alignOffset as number | undefined,
      collisionPadding: collisionPadding as never,
      collisionBoundary: collisionBoundary as never,
      defaultPlacement: "bottom-start",
      defaultOffset: 4,
    }),
  );

  const handle = usePrimitive(datePickerPrimitive, () => ({
    value, defaultValue, min, max, today, isDateDisabled, open, disabled, readOnly,
    name, required, label, locale, weekStartsOn, hint, clearable, presets, defaultOpen,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
    onOpenChange: onOpenChange ?? onopenchange,
  } as never));

  const kernel = handle.api as {
    openedFrom(): string | undefined;
    isOpen(): boolean;
    choose(date: CivilDate): void;
    visibleMonth(): CivilDate;
    calendarLabel(): string;
    calendarDisabled(date: CivilDate): boolean;
    value(): CivilDate | undefined;
  };

  let fieldNode = $state<HTMLInputElement | null>(null);
  let triggerNode = $state<HTMLButtonElement | null>(null);
  let panelNode = $state<HTMLElement | null>(null);

  const focusOpener = (): void => {
    if (kernel.openedFrom() === "button") {
      triggerNode?.focus();
    } else {
      fieldNode?.focus();
    }
  };
  const focusField = (): void => {
    fieldNode?.focus();
  };
  const settleFocus = (): void => {
    if (!kernel.isOpen()) {
      focusOpener();
    }
  };
  const choose = (date: CivilDate): void => {
    kernel.choose(date);
    fieldNode?.focus();
  };

  let binding: { destroy(): void } | null = null;
  $effect(() => {
    handle.revision;
    const panelOpen = (handle.state as { open?: boolean }).open === true;
    const anchor = fieldNode ?? triggerNode;
    binding?.destroy();
    binding = null;
    if (!panelOpen || panelNode === null || anchor === null) {
      return;
    }
    binding = positionElement(anchor, panelNode, {
      placement: resolved.placement,
      offset: resolved.offset,
      alignOffset,
      padding: resolved.padding,
      boundary: resolved.boundary,
      arrow: arrow as never,
      arrowPadding,
    } as never) as never;
  });

  onDestroy(() => {
    binding?.destroy();
    binding = null;
    panelNode?.remove();
  });

  const root = $derived(handle.part("root"));
  const input = $derived(handle.part("input"));
  const clear = $derived(handle.part("clear"));
  const clearIcon = $derived(handle.part("clear-icon"));
  const trigger = $derived(handle.part("trigger"));
  const triggerIcon = $derived(handle.part("trigger-icon"));
  const hintPart = $derived(handle.part("hint"));
  const previous = $derived(handle.part("previous"));
  const next = $derived(handle.part("next"));
  const nav = $derived(handle.part("panel-nav"));
  const calendarHost = $derived(handle.part("calendar-host"));
  const panel = $derived(handle.part("panel"));
  const panelContent = $derived(handle.part("panel-content"));
  const carrier = $derived(handle.part("carrier"));

  const state = $derived(handle.state as { open?: boolean });
  const panelOpen = $derived(state.open === true);
  const selectedValue = $derived.by(() => {
    handle.revision;
    return kernel.value();
  });
  const visibleMonth = $derived.by(() => {
    handle.revision;
    return kernel.visibleMonth();
  });
  const presetList = $derived(presets as readonly { label: string; value: CivilDate }[]);
  const snippet = $derived(typeof children === "function" ? (children as Snippet) : undefined);

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === "Escape" && event.defaultPrevented) {
      focusOpener();
    }
  }
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, { ...rest, onkeydown: onKeyDown })}>
    {#if input}<svelte:element this={input.tag} bind:this={fieldNode} {...partProps(input, id !== undefined ? { id } : {})}></svelte:element>{/if}
    {#if clear}<svelte:element this={clear.tag} {...partProps(clear, { onclick: focusField })}>{#if clearIcon}<svelte:element this={clearIcon.tag} {...partProps(clearIcon)}>×</svelte:element>{:else}×{/if}</svelte:element>{/if}
    {#if trigger}<svelte:element this={trigger.tag} bind:this={triggerNode} {...partProps(trigger, { onclick: settleFocus })}>{#if triggerIcon}<svelte:element this={triggerIcon.tag} {...partProps(triggerIcon)}>▾</svelte:element>{:else}▾{/if}</svelte:element>{/if}
    {#if hintPart}<svelte:element this={hintPart.tag} {...partProps(hintPart)}>{hint as string ?? ""}</svelte:element>{/if}
    {#if panel}
      <svelte:element this={panel.tag} bind:this={panelNode} use:portal {...partProps(panel, { style: "position:fixed;left:0;top:0;" })}>
        {#if nav}
          <svelte:element this={nav.tag} {...partProps(nav)}>
            {#if previous}<svelte:element this={previous.tag} {...partProps(previous)}><span aria-hidden="true">‹</span></svelte:element>{/if}
            {#if next}<svelte:element this={next.tag} {...partProps(next)}><span aria-hidden="true">›</span></svelte:element>{/if}
          </svelte:element>
        {/if}
        {#if calendarHost}
          <svelte:element this={calendarHost.tag} {...partProps(calendarHost)}>
            {#if panelOpen}
              <Calendar
                month={visibleMonth}
                weekStartsOn={weekStartsOn}
                locale={locale}
                label={kernel.calendarLabel()}
                isDateDisabled={(date: CivilDate) => kernel.calendarDisabled(date)}
                onSelect={choose}
                selected={selectedValue}
                today={today}
              />
            {/if}
          </svelte:element>
        {/if}
        {#each presetList as preset, index ("preset:" + preset.label + ":" + preset.value.year + "-" + preset.value.month + "-" + preset.value.day)}
          {@const presetPart = handle.part("preset", { index })}
          {#if presetPart}<svelte:element this={presetPart.tag} {...partProps(presetPart, { onclick: focusField })}>{preset.label}</svelte:element>{/if}
        {/each}
        {#if panelContent}<svelte:element this={panelContent.tag} {...partProps(panelContent)}>{#if snippet}{@render snippet()}{/if}</svelte:element>{/if}
      </svelte:element>
    {/if}
    {#if carrier}<svelte:element this={carrier.tag} {...partProps(carrier)}></svelte:element>{/if}
  </svelte:element>
{/if}
