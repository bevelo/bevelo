<script module lang="ts">
  import type { Snippet } from "svelte";
  import type { ListboxOption, PopupPlacementProps, PrimitiveSelectOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One option row's state, as the `item` snippet receives it. */
  export interface SelectOptionState {
    readonly index: number;
    readonly value: string;
    readonly label: string;
    readonly disabled: boolean;
    readonly selected: boolean;
    readonly active: boolean;
  }

  /** Props for `Select`. `value` and `open` are bindable. */
  export interface SelectProps
    extends PrimitiveProps<
      PrimitiveSelectOptions,
      Omit<PopupPlacementProps, "alignOffset"> & {
        /** Renders an option's content in place of its label text. */
        item?: Snippet<[ListboxOption, SelectOptionState]> | undefined;
        /** The selected row's mark inside the indicator part. */
        checkmark?: string | Snippet | undefined;
        /** The clear button's content. */
        clearIcon?: string | Snippet | undefined;
        /** The select-all row's text. */
        selectAllLabel?: string | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Select` on the headless path: the primitive owns
  // the selection machine, the typeahead, positioning/dismissal bindings, and
  // focus orchestration; Svelte owns the elements.
  import { selectPrimitive, resolvePlacement } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, portal, splitOptions } from "./headless.svelte.js";
  import { bound } from "./bound.svelte.js";
  import Describe from "./describe.svelte";

  const EMPTY_OPTIONS: readonly ListboxOption[] = [];

  let {
    value = $bindable(), open = $bindable(), item, checkmark = "✓", clearIcon = "×",
    selectAllLabel = "Select all",
    side, align, sideOffset, collisionPadding, collisionBoundary,
    ...rest
  }: SelectProps = $props();

  const split = $derived(splitOptions(selectPrimitive, rest));

  const resolved = $derived(
    resolvePlacement({
      placement: split.options.placement,
      offset: split.options.offset,
      side,
      align,
      sideOffset,
      collisionPadding,
      collisionBoundary,
      defaultPlacement: "bottom",
      defaultOffset: 8,
    }),
  );

  const valueBound = bound(value);
  const openBound = bound(open);

  const _uid = $props.id();
  const handle = usePrimitive(selectPrimitive, () => {
    const report = split.options.onChange ?? split.options.onValueChange;
    const reportOpen = split.options.onOpenChange;
    return {
      ...split.options,
      placement: resolved.placement,
      offset: resolved.offset,
      padding: split.options.padding ?? resolved.padding,
      boundary: split.options.boundary ?? resolved.boundary,
      value: valueBound.option(value),
      defaultValue: value ?? split.options.defaultValue,
      open: openBound.option(open),
      defaultOpen: open ?? split.options.defaultOpen,
      onChange: (next: string | string[] | null | undefined) => {
        valueBound.reported(next);
        value = next;
        report?.(next);
      },
      onValueChange: undefined,
      onOpenChange: (next: boolean) => {
        openBound.reported(next);
        open = next;
        reportOpen?.(next);
      },
    };
  }, _uid);

  const api = handle.api;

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
      ? (split.options.options ?? EMPTY_OPTIONS).find((option) => option.value === selected[0])
      : undefined,
  );
  const sections = $derived.by(() => {
    handle.revision;
    return api.sections();
  });
</script>

{#snippet optionRow(entry: { index: number; option: ListboxOption })}
  {@const optionPart = handle.part("option", { index: entry.index })}
  {@const icon = handle.part("icon", { index: entry.index, scope: "item" })}
  {@const labelPart = handle.part("label", { index: entry.index, scope: "item" })}
  {@const indicatorPart = handle.part("indicator", { index: entry.index, scope: "item" })}
  {#if optionPart}
    {@const optionState = optionPart.state as unknown as SelectOptionState}
    <svelte:element this={optionPart.tag} use:bindPartAction={{ handle, name: "option", address: { index: entry.index }, revision: handle.revision }} {...partProps(optionPart)}>{#if icon && entry.option.icon !== undefined}<svelte:element this={icon.tag} {...partProps(icon)}><Describe node={entry.option.icon} /></svelte:element>{/if}{#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{#if item}{@render item(entry.option, optionState)}{:else}{entry.option.label}{/if}</svelte:element>{:else if item}{@render item(entry.option, optionState)}{:else}{entry.option.label}{/if}{#if indicatorPart}<svelte:element this={indicatorPart.tag} {...partProps(indicatorPart)}>{#if typeof checkmark === "function"}{@render checkmark()}{:else}{checkmark}{/if}</svelte:element>{/if}</svelte:element>
  {/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    <div data-slot="select-trigger-group">
      {#if button}
        <svelte:element this={button.tag} use:bindPartAction={{ handle, name: "button", revision: handle.revision }} {...partProps(button)}>{#if valueIconPart && selectedOption?.icon !== undefined}<svelte:element this={valueIconPart.tag} {...partProps(valueIconPart)}><Describe node={selectedOption.icon} /></svelte:element>{/if}{#if valuePart}<svelte:element this={valuePart.tag} {...partProps(valuePart)}>{state.text ?? ""}</svelte:element>{/if}</svelte:element>
      {/if}
      {#if clear}
        <svelte:element this={clear.tag} {...partProps(clear)}>{#if typeof clearIcon === "function"}{@render clearIcon()}{:else}{clearIcon}{/if}</svelte:element>
      {/if}
    </div>
    {#if content}
      <svelte:element this={content.tag} use:portal use:bindPartAction={{ handle, name: "content", revision: handle.revision }} {...partProps(content, { style: "position:fixed;left:0;top:0;margin:0;" })}>{#if input}<svelte:element this={input.tag} use:bindPartAction={{ handle, name: "input", revision: handle.revision }} {...partProps(input, { onchange: () => {} })}></svelte:element>{/if}{#if listbox}<svelte:element this={listbox.tag} {...partProps(listbox)}>{#if all}<svelte:element this={all.tag} use:bindPartAction={{ handle, name: "all", revision: handle.revision }} {...partProps(all)}>{selectAllLabel}</svelte:element>{/if}{#each sections as section, index (section.group ?? "section:" + index)}{#if section.group === undefined}{#each section.options as entry (entry.option.value)}{@render optionRow(entry)}{/each}{:else}{@const group = handle.part("group", { index })}{@const groupLabel = handle.part("label", { index, scope: "group" })}{#if group}<svelte:element this={group.tag} {...partProps(group)}>{#if groupLabel}<svelte:element this={groupLabel.tag} {...partProps(groupLabel)}>{section.group}</svelte:element>{/if}{#each section.options as entry (entry.option.value)}{@render optionRow(entry)}{/each}</svelte:element>{/if}{/if}{/each}</svelte:element>{/if}{#if statusPart}<svelte:element this={statusPart.tag} {...partProps(statusPart)}>{split.options.status ?? ""}</svelte:element>{/if}</svelte:element>
    {/if}
    {#each selected as selectedValue, index ("carrier:" + selectedValue + ":" + index)}
      {@const carrier = handle.part("carrier", { index })}
      {#if carrier}<svelte:element this={carrier.tag} {...partProps(carrier)}></svelte:element>{/if}
    {/each}
  </svelte:element>
{/if}
