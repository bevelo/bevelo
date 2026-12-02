<script lang="ts">
  // The Svelte adapter for `Combobox` on the headless path: the primitive owns
  // the filter machine, the typeahead and the open graph; the anchored-panel
  // binding owns positioning and dismissal; Svelte owns the elements. The
  // input is the anchor: a press inside it is not an outside press.
  import { comboboxPrimitive, resolvePlacement } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, portal } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  const EMPTY_OPTIONS: readonly never[] = [];

  interface ComboOption {
    value: string;
    label: string;
    disabled?: boolean;
    icon?: Child;
  }

  let {
    value = undefined, defaultValue = undefined, open = undefined, defaultOpen = undefined,
    inputValue = undefined, disabled = undefined, label = "", showLabel = undefined,
    trigger = undefined, clearable = undefined, create = undefined,
    indicator = undefined, status = undefined, valueIcon = undefined,
    name = undefined, form = undefined, required = undefined,
    options = EMPTY_OPTIONS, filter = undefined,
    placement = undefined, side = undefined, align = undefined,
    sideOffset = undefined, alignOffset = undefined, collisionPadding = undefined,
    collisionBoundary = undefined, arrow = undefined, arrowPadding = undefined, id = undefined,
    oncreate = undefined, onchange = undefined, onvaluechange = undefined,
    oninput = undefined, oninputchange = undefined, onopenchange = undefined, onclear = undefined,
    onCreate = undefined, onChange = undefined, onValueChange = undefined,
    onInput = undefined, onInputChange = undefined, onOpenChange = undefined, onClear = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const resolved = $derived(
    resolvePlacement({
      placement: placement as never,
      side: side as never,
      align: align as never,
      sideOffset: sideOffset as number | undefined,
      alignOffset: alignOffset as number | undefined,
      collisionPadding: collisionPadding as never,
      collisionBoundary: collisionBoundary as never,
      defaultPlacement: "bottom",
      defaultOffset: 8,
    }),
  );

  const _uid = $props.id();
  const handle = usePrimitive(comboboxPrimitive, () => ({
    value, defaultValue, open, defaultOpen, inputValue, disabled, label, showLabel,
    trigger, clearable, create, indicator, status, valueIcon, name, form, required,
    options, filter,
    placement: resolved.placement,
    offset: resolved.offset ?? 8,
    alignOffset,
    padding: resolved.padding,
    boundary: resolved.boundary,
    arrow,
    arrowPadding,
    onCreate: onCreate ?? oncreate,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
    onInput: onInput ?? oninput,
    onInputChange: onInputChange ?? oninputchange,
    onOpenChange: onOpenChange ?? onopenchange,
    onClear: onClear ?? onclear,
    id,
  } as never), _uid);

  const api = handle.api as {
    createText(): string;
    sections(): readonly {
      group?: string;
      options: readonly { index: number; option: ComboOption }[];
    }[];
  };

  const root = $derived(handle.part("root"));
  const state = $derived(handle.state as { value?: string });
  const labelPart = $derived(handle.part("label"));
  const inputPart = $derived(handle.part("input"));
  const triggerPart = $derived(handle.part("trigger"));
  const clearPart = $derived(handle.part("clear"));
  const valueIconPart = $derived(handle.part("icon", { scope: "value" }));
  const content = $derived(handle.part("content"));
  const list = $derived(handle.part("list"));
  const createRow = $derived(handle.part("create"));
  const empty = $derived(handle.part("empty"));
  const statusPart = $derived(handle.part("status"));
  const carrier = $derived(handle.part("carrier"));

  const selectedOption = $derived(
    state.value === undefined
      ? undefined
      : (options as readonly ComboOption[]).find((option) => option.value === state.value),
  );
  const sections = $derived.by(() => {
    handle.revision;
    return api.sections();
  });
  const createText = $derived.by(() => {
    handle.revision;
    return create !== undefined ? api.createText() : "";
  });
</script>

{#snippet optionRow(entry: { index: number; option: ComboOption })}
  {@const optionPart = handle.part("option", { index: entry.index })}
  {@const icon = handle.part("icon", { index: entry.index, scope: "item" })}
  {@const labelNode = handle.part("label", { index: entry.index, scope: "item" })}
  {@const indicatorNode = handle.part("indicator", { index: entry.index, scope: "item" })}
  {#if optionPart}
    <svelte:element this={optionPart.tag} use:bindPartAction={{ handle: handle as never, name: "option", address: { index: entry.index }, revision: handle.revision }} {...partProps(optionPart)}>{#if icon && entry.option.icon !== undefined}<svelte:element this={icon.tag} {...partProps(icon)}><Describe node={entry.option.icon} /></svelte:element>{/if}{#if labelNode}<svelte:element this={labelNode.tag} {...partProps(labelNode)}>{entry.option.label}</svelte:element>{:else}{entry.option.label}{/if}{#if indicatorNode}<svelte:element this={indicatorNode.tag} {...partProps(indicatorNode)}>✓</svelte:element>{/if}</svelte:element>
  {/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    {#if valueIconPart && selectedOption?.icon !== undefined}<svelte:element this={valueIconPart.tag} {...partProps(valueIconPart)}><Describe node={selectedOption.icon} /></svelte:element>{/if}
    {#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{label as string}</svelte:element>{/if}
    {#if inputPart}<svelte:element this={inputPart.tag} use:bindPartAction={{ handle: handle as never, name: "input", revision: handle.revision }} {...partProps(inputPart, { onchange: () => {} })}></svelte:element>{/if}
    {#if triggerPart}<svelte:element this={triggerPart.tag} use:bindPartAction={{ handle: handle as never, name: "trigger", revision: handle.revision }} {...partProps(triggerPart)}><span aria-hidden="true">▾</span></svelte:element>{/if}
    {#if clearPart}<svelte:element this={clearPart.tag} {...partProps(clearPart)}>×</svelte:element>{/if}
    {#if content}
      <svelte:element this={content.tag} use:portal use:bindPartAction={{ handle: handle as never, name: "content", revision: handle.revision }} {...partProps(content, { style: "position:fixed;left:0;top:0;margin:0;" })}>{#if list}<svelte:element this={list.tag} {...partProps(list)}>{#each sections as section, index (section.group ?? "section:" + index)}{#if section.group === undefined}{#each section.options as entry (entry.option.value)}{@render optionRow(entry)}{/each}{:else}{@const group = handle.part("group", { index })}{@const groupLabel = handle.part("label", { index, scope: "group" })}{#if group}<svelte:element this={group.tag} {...partProps(group)}>{#if groupLabel}<svelte:element this={groupLabel.tag} {...partProps(groupLabel)}>{section.group}</svelte:element>{/if}{#each section.options as entry (entry.option.value)}{@render optionRow(entry)}{/each}</svelte:element>{/if}{/if}{/each}{#if createRow}<svelte:element this={createRow.tag} use:bindPartAction={{ handle: handle as never, name: "create", revision: handle.revision }} {...partProps(createRow)}>Create “{createText}”</svelte:element>{/if}</svelte:element>{/if}{#if empty}<svelte:element this={empty.tag} {...partProps(empty)}>No results</svelte:element>{/if}{#if statusPart}<svelte:element this={statusPart.tag} {...partProps(statusPart)}>{status as string ?? ""}</svelte:element>{/if}</svelte:element>
    {/if}
    {#if carrier}<svelte:element this={carrier.tag} {...partProps(carrier)}></svelte:element>{/if}
  </svelte:element>
{/if}
