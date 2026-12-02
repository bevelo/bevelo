<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type {
    ChangeDetails,
    ListboxOption,
    PopupPlacementProps,
    PrimitiveComboboxOptions,
  } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One option row's state, as the `item` snippet receives it. */
  export interface ComboboxOptionState {
    readonly index: number;
    readonly value: string;
    readonly label: string;
    readonly disabled: boolean;
    readonly selected: boolean;
    readonly active: boolean;
  }

  /** Props for `Combobox`. `value`, `open` and `inputValue` are bindable. */
  export interface ComboboxProps
    extends PrimitiveProps<
      PrimitiveComboboxOptions,
      Omit<PopupPlacementProps, "alignOffset"> & {
        /** Renders an option's content in place of its label text. */
        item?: Snippet<[ListboxOption, ComboboxOptionState]> | undefined;
        /** The selected row's mark inside the indicator part. */
        checkmark?: string | Snippet | undefined;
        /** The trigger button's content. */
        chevron?: string | Snippet | undefined;
        /** The clear button's content. */
        clearIcon?: string | Snippet | undefined;
        /** Text shown when no option matches. */
        emptyText?: string | Snippet | undefined;
        /** The create row's text for the typed value. */
        createLabel?: ((text: string) => string) | undefined;
        /** The element the panel portals into instead of the layer root. */
        container?: HTMLElement | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Combobox` on the headless path: the primitive owns
  // the filter machine, the typeahead and the open graph; the anchored-panel
  // binding owns positioning and dismissal; Svelte owns the elements. The
  // input is the anchor: a press inside it is not an outside press.
  import { comboboxPrimitive, resolvePlacement } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, portal, splitOptions } from "./headless.svelte.js";
  import { bound } from "./bound.svelte.js";
  import Describe from "./describe.svelte";

  const EMPTY_OPTIONS: readonly ListboxOption[] = [];

  let {
    value = $bindable(), open = $bindable(), inputValue = $bindable(),
    item, checkmark = "✓", chevron = "▾", clearIcon = "×", emptyText = "No results",
    createLabel = (text: string) => `Create “${text}”`,
    side, align, container,
    ...rest
  }: ComboboxProps = $props();

  const split = $derived(splitOptions(comboboxPrimitive, rest));

  const resolved = $derived(
    resolvePlacement({
      placement: split.options.placement,
      offset: split.options.offset,
      side,
      align,
      defaultPlacement: "bottom",
      defaultOffset: 8,
    }),
  );

  const valueBound = bound(value);
  const openBound = bound(open);
  // The field starts from the chosen label, so only a non-empty starting text
  // is the host's.
  const textBound = bound(inputValue === undefined ? undefined : "");

  const _uid = $props.id();
  const handle = usePrimitive(comboboxPrimitive, () => {
    const report = split.options.onChange;
    const reportInput = split.options.onInput;
    const reportOpen = split.options.onOpenChange;
    return {
      ...split.options,
      placement: resolved.placement,
      offset: resolved.offset,
      value: valueBound.option(value),
      defaultValue: value ?? split.options.defaultValue,
      open: openBound.option(open),
      defaultOpen: open ?? split.options.defaultOpen,
      inputValue: textBound.option(inputValue),
      onChange: (next: string | undefined, details: ChangeDetails<string>) => {
        report?.(next, details);
        if (details.canceled) return;
        valueBound.reported(next);
        value = next;
      },
      onInput: (text: string) => {
        textBound.reported(text);
        inputValue = text;
        reportInput?.(text);
      },
      onOpenChange: (next: boolean, details: ChangeDetails<string>) => {
        reportOpen?.(next, details);
        if (details.canceled) return;
        openBound.reported(next);
        open = next;
      },
    };
  }, _uid);

  const api = handle.api;

  /** The primitive's api plus focus, value and query helpers. */
  export function controller() {
    return {
      ...api,
      focus: () => (document.getElementById(api.instanceId() + "-input") ?? undefined)?.focus(),
      setValue: (next: string | readonly string[] | null) => {
        if (typeof next === "string") api.choose(next);
        else if (next === null) api.clear();
      },
      getValue: () => api.value(),
      setQuery: (query: string) => api.typeText(query),
    };
  }

  // Restoring the chosen label is not reported as typing; the binding still
  // follows the field.
  $effect(() => {
    handle.revision;
    if (textBound.hostOwned) return;
    const text = api.displayedText();
    if (text !== inputValue) {
      textBound.reported(text);
      inputValue = text;
    }
  });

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
      : (split.options.options ?? EMPTY_OPTIONS).find((option) => option.value === state.value),
  );
  const sections = $derived.by(() => {
    handle.revision;
    return api.sections();
  });
  const createText = $derived.by(() => {
    handle.revision;
    return split.options.create !== undefined ? api.createText() : "";
  });
</script>

{#snippet glyph(content: string | Snippet)}{#if typeof content === "function"}{@render content()}{:else}{content}{/if}{/snippet}

{#snippet optionRow(entry: { index: number; option: ListboxOption })}
  {@const optionPart = handle.part("option", { index: entry.index })}
  {@const icon = handle.part("icon", { index: entry.index, scope: "item" })}
  {@const labelNode = handle.part("label", { index: entry.index, scope: "item" })}
  {@const indicatorNode = handle.part("indicator", { index: entry.index, scope: "item" })}
  {#if optionPart}
    {@const optionState = optionPart.state as unknown as ComboboxOptionState}
    <svelte:element this={optionPart.tag} use:bindPartAction={{ handle, name: "option", address: { index: entry.index }, revision: handle.revision }} {...partProps(optionPart)}>{#if icon && entry.option.icon !== undefined}<svelte:element this={icon.tag} {...partProps(icon)}><Describe node={entry.option.icon} /></svelte:element>{/if}{#if labelNode}<svelte:element this={labelNode.tag} {...partProps(labelNode)}>{#if item}{@render item(entry.option, optionState)}{:else}{entry.option.label}{/if}</svelte:element>{:else if item}{@render item(entry.option, optionState)}{:else}{entry.option.label}{/if}{#if indicatorNode}<svelte:element this={indicatorNode.tag} {...partProps(indicatorNode)}>{@render glyph(checkmark)}</svelte:element>{/if}</svelte:element>
  {/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#if valueIconPart && selectedOption?.icon !== undefined}<svelte:element this={valueIconPart.tag} {...partProps(valueIconPart)}><Describe node={selectedOption.icon} /></svelte:element>{/if}
    {#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{split.options.label ?? ""}</svelte:element>{/if}
    {#if inputPart}<svelte:element this={inputPart.tag} use:bindPartAction={{ handle, name: "input", revision: handle.revision }} {...partProps(inputPart, { onchange: () => {} })}></svelte:element>{/if}
    {#if triggerPart}<svelte:element this={triggerPart.tag} use:bindPartAction={{ handle, name: "trigger", revision: handle.revision }} {...partProps(triggerPart)}><span aria-hidden="true">{@render glyph(chevron)}</span></svelte:element>{/if}
    {#if clearPart}<svelte:element this={clearPart.tag} {...partProps(clearPart)}>{@render glyph(clearIcon)}</svelte:element>{/if}
    {#if content}
      <svelte:element this={content.tag} use:portal={container} use:bindPartAction={{ handle, name: "content", revision: handle.revision }} {...partProps(content, { style: "position:fixed;left:0;top:0;margin:0;" })}>{#if list}<svelte:element this={list.tag} {...partProps(list)}>{#each sections as section, index (section.group ?? "section:" + index)}{#if section.group === undefined}{#each section.options as entry (entry.option.value)}{@render optionRow(entry)}{/each}{:else}{@const group = handle.part("group", { index })}{@const groupLabel = handle.part("label", { index, scope: "group" })}{#if group}<svelte:element this={group.tag} {...partProps(group)}>{#if groupLabel}<svelte:element this={groupLabel.tag} {...partProps(groupLabel)}>{section.group}</svelte:element>{/if}{#each section.options as entry (entry.option.value)}{@render optionRow(entry)}{/each}</svelte:element>{/if}{/if}{/each}{#if createRow}<svelte:element this={createRow.tag} use:bindPartAction={{ handle, name: "create", revision: handle.revision }} {...partProps(createRow)}>{createLabel(createText)}</svelte:element>{/if}</svelte:element>{/if}{#if empty}<svelte:element this={empty.tag} {...partProps(empty)}>{@render glyph(emptyText)}</svelte:element>{/if}{#if statusPart}<svelte:element this={statusPart.tag} {...partProps(statusPart)}>{split.options.status ?? ""}</svelte:element>{/if}</svelte:element>
    {/if}
    {#if carrier}<svelte:element this={carrier.tag} {...partProps(carrier)}></svelte:element>{/if}
  </svelte:element>
{/if}
