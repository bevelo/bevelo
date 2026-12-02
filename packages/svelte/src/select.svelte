<script lang="ts">
  // The Svelte adapter for `Select` on the headless path: the primitive owns
  // the selection machine, the typeahead, positioning/dismissal bindings, and
  // focus orchestration; Svelte owns the elements.
  import { selectPrimitive, resolvePlacement } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, portal } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  const EMPTY_OPTIONS: readonly never[] = [];

  interface SelectOption {
    value: string;
    label: string;
    disabled?: boolean;
    icon?: Child;
  }

  let {
    value = undefined, defaultValue = undefined, multiple = undefined,
    disabled = undefined, readOnly = undefined, invalid = undefined,
    label = "", options = EMPTY_OPTIONS, placeholder = undefined,
    clearable = undefined, searchable = undefined, selectAll = undefined,
    status = undefined, indicator = undefined, valueIcon = undefined,
    name = undefined, form = undefined, required = undefined,
    placement = undefined, side = undefined, align = undefined,
    sideOffset = undefined, alignOffset = undefined, collisionPadding = undefined,
    collisionBoundary = undefined, open = undefined, defaultOpen = undefined,
    arrow = undefined, arrowPadding = undefined, id = undefined,
    onchange = undefined, onvaluechange = undefined, onopenchange = undefined, onclear = undefined,
    onChange = undefined, onValueChange = undefined, onOpenChange = undefined, onClear = undefined,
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
  const handle = usePrimitive(selectPrimitive, () => ({
    value, defaultValue, multiple, disabled, readOnly, invalid, label, options,
    placeholder, clearable, searchable, selectAll, status, indicator, valueIcon,
    name, form, required,
    placement: resolved.placement,
    offset: resolved.offset ?? 8,
    alignOffset,
    padding: resolved.padding,
    boundary: resolved.boundary,
    arrow,
    arrowPadding,
    open, defaultOpen,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
    onOpenChange: onOpenChange ?? onopenchange,
    onClear: onClear ?? onclear,
    id,
  } as never), _uid);

  const api = handle.api as {
    sections(): readonly {
      group?: string;
      options: readonly { index: number; option: SelectOption }[];
    }[];
  };

  const root = $derived(handle.part("root"));
  const state = $derived(handle.state as { values?: readonly string[]; text?: string });
  const button = $derived(handle.part("button"));
  const valuePart = $derived(handle.part("value"));
  const valueIconPart = $derived(handle.part("icon", { scope: "value" }));
  const clear = $derived(handle.part("clear"));
  const content = $derived(handle.part("content"));
  const input = $derived(handle.part("input"));
  const listbox = $derived(handle.part("listbox"));
  const all = $derived(handle.part("all"));
  const statusPart = $derived(handle.part("status"));

  const selected = $derived(state.values ?? []);
  const selectedOption = $derived(
    selected.length === 1
      ? (options as readonly SelectOption[]).find((option) => option.value === selected[0])
      : undefined,
  );
  const sections = $derived.by(() => {
    handle.revision;
    return api.sections();
  });
</script>

{#snippet optionRow(entry: { index: number; option: SelectOption })}
  {@const optionPart = handle.part("option", { index: entry.index })}
  {@const icon = handle.part("icon", { index: entry.index, scope: "item" })}
  {@const labelPart = handle.part("label", { index: entry.index, scope: "item" })}
  {@const indicatorPart = handle.part("indicator", { index: entry.index, scope: "item" })}
  {#if optionPart}
    <svelte:element this={optionPart.tag} use:bindPartAction={{ handle: handle as never, name: "option", address: { index: entry.index }, revision: handle.revision }} {...partProps(optionPart)}>{#if icon && entry.option.icon !== undefined}<svelte:element this={icon.tag} {...partProps(icon)}><Describe node={entry.option.icon} /></svelte:element>{/if}{#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{entry.option.label}</svelte:element>{:else}{entry.option.label}{/if}{#if indicatorPart}<svelte:element this={indicatorPart.tag} {...partProps(indicatorPart)}>✓</svelte:element>{/if}</svelte:element>
  {/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    <div data-slot="select-trigger-group">
      {#if button}
        <svelte:element this={button.tag} use:bindPartAction={{ handle: handle as never, name: "button", revision: handle.revision }} {...partProps(button)}>{#if valueIconPart && selectedOption?.icon !== undefined}<svelte:element this={valueIconPart.tag} {...partProps(valueIconPart)}><Describe node={selectedOption.icon} /></svelte:element>{/if}{#if valuePart}<svelte:element this={valuePart.tag} {...partProps(valuePart)}>{state.text ?? ""}</svelte:element>{/if}</svelte:element>
      {/if}
      {#if clear}
        <svelte:element this={clear.tag} {...partProps(clear)}>×</svelte:element>
      {/if}
    </div>
    {#if content}
      <svelte:element this={content.tag} use:portal use:bindPartAction={{ handle: handle as never, name: "content", revision: handle.revision }} {...partProps(content, { style: "position:fixed;left:0;top:0;margin:0;" })}>{#if input}<svelte:element this={input.tag} use:bindPartAction={{ handle: handle as never, name: "input", revision: handle.revision }} {...partProps(input, { onchange: () => {} })}></svelte:element>{/if}{#if listbox}<svelte:element this={listbox.tag} {...partProps(listbox)}>{#if all}<svelte:element this={all.tag} use:bindPartAction={{ handle: handle as never, name: "all", revision: handle.revision }} {...partProps(all)}>Select all</svelte:element>{/if}{#each sections as section, index (section.group ?? "section:" + index)}{#if section.group === undefined}{#each section.options as entry (entry.option.value)}{@render optionRow(entry)}{/each}{:else}{@const group = handle.part("group", { index })}{@const groupLabel = handle.part("label", { index, scope: "group" })}{#if group}<svelte:element this={group.tag} {...partProps(group)}>{#if groupLabel}<svelte:element this={groupLabel.tag} {...partProps(groupLabel)}>{section.group}</svelte:element>{/if}{#each section.options as entry (entry.option.value)}{@render optionRow(entry)}{/each}</svelte:element>{/if}{/if}{/each}</svelte:element>{/if}{#if statusPart}<svelte:element this={statusPart.tag} {...partProps(statusPart)}>{status as string ?? ""}</svelte:element>{/if}</svelte:element>
    {/if}
    {#each selected as selectedValue, index ("carrier:" + selectedValue + ":" + index)}
      {@const carrier = handle.part("carrier", { index })}
      {#if carrier}<svelte:element this={carrier.tag} {...partProps(carrier)}></svelte:element>{/if}
    {/each}
  </svelte:element>
{/if}
