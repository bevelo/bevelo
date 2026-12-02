<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type {
    ListboxOption,
    PopupPlacementProps,
    PrimitiveSelectApi,
    PrimitiveSelectOptions,
  } from "@bevelo/core";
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

  /** The trigger's selection, as the `selection` snippet receives it. */
  export interface SelectValueState {
    /** The trigger's text for the selection; "" with nothing selected. */
    readonly label: string;
    /** Every selected option's label, in selection order. */
    readonly labels: readonly string[];
    readonly value: string | readonly string[] | null | undefined;
    readonly values: readonly string[];
    /** Whether nothing is selected, so the placeholder is showing. */
    readonly placeholder: boolean;
  }

  /** The list's state, as the `empty` and `statusText` snippets receive it. */
  export interface SelectListState {
    /** The `status` prop, or "idle". */
    readonly status: string;
    /** The search field's text. */
    readonly query: string;
    /** How many rows the list shows. */
    readonly count: number;
    readonly empty: boolean;
    /** Whether `status` is "loading". */
    readonly loading: boolean;
  }

  /** Where the panel portals: an element, a fragment, or a function returning one. */
  export type SelectContainer =
    | HTMLElement
    | DocumentFragment
    | null
    | (() => HTMLElement | DocumentFragment | undefined);

  /** What `api()` returns: the primitive's api plus trigger focus and value access. */
  export type SelectApi = PrimitiveSelectApi & {
    /** Focuses the trigger. */
    focus(): void;
    /** `null` clears; an array clears, then selects each value; a string selects it. */
    setValue(value: string | readonly string[] | null): void;
    /** The selection in effect, or undefined. */
    getValue(): string | string[] | undefined;
  };

  /** Props for `Select`. `value` and `open` are bindable. Bind the instance with `bind:this` and call `api()`. */
  export interface SelectProps
    extends PrimitiveProps<
      PrimitiveSelectOptions,
      Omit<PopupPlacementProps, "alignOffset"> & {
        /** Renders an option's content in place of its label text. */
        item?: Snippet<[ListboxOption, SelectOptionState]> | undefined;
        /** Renders the trigger's value in place of its text. */
        selection?: Snippet<[SelectValueState]> | undefined;
        /** Rendered as `div[data-part="empty"]` inside the panel while the list has no rows. */
        empty?: Snippet<[SelectListState]> | undefined;
        /** Replaces the `status` text inside the panel's status region. */
        statusText?: Snippet<[SelectListState]> | undefined;
        /** The selected row's mark inside the indicator part. */
        checkmark?: string | Snippet | undefined;
        /** The clear button's content. */
        clearIcon?: string | Snippet | undefined;
        /** The select-all row's text. */
        selectAllLabel?: string | undefined;
        /** Reports the search field's text as it changes. */
        onQueryChange?: ((query: string) => void) | undefined;
        /** Reports the highlighted row's value and index whenever the highlight moves. */
        onHighlight?:
          | ((value: string | undefined, details: { readonly index: number }) => void)
          | undefined;
        /** Where the panel portals. Defaults to the document's layer root. */
        container?: SelectContainer | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Select` on the headless path: the primitive owns
  // the selection machine, the typeahead, positioning/dismissal bindings, and
  // focus orchestration; Svelte owns the elements.
  import { onDestroy } from "svelte";
  import { selectPrimitive, resolvePlacement } from "@bevelo/core";
  import type { PrimitiveSelectState } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, portal, splitOptions } from "./headless.svelte.js";
  import { bound } from "./bound.svelte.js";
  import Describe from "./describe.svelte";

  const EMPTY_OPTIONS: readonly ListboxOption[] = [];

  let {
    value = $bindable(), open = $bindable(), item, selection, empty, statusText,
    checkmark = "✓", clearIcon = "×", selectAllLabel = "Select all",
    onQueryChange, onHighlight, container,
    side, align,
    ...rest
  }: SelectProps = $props();

  const split = $derived(splitOptions(selectPrimitive, rest));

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

  const _uid = $props.id();
  const handle = usePrimitive(selectPrimitive, () => {
    const report = split.options.onChange;
    const reportOpen = split.options.onOpenChange;
    return {
      ...split.options,
      placement: resolved.placement,
      offset: resolved.offset,
      value: valueBound.option(value),
      defaultValue: value ?? split.options.defaultValue,
      open: openBound.option(open),
      defaultOpen: open ?? split.options.defaultOpen,
      onChange: (next: string | string[] | null | undefined) => {
        valueBound.reported(next);
        value = next;
        report?.(next);
      },
      onOpenChange: (next: boolean) => {
        openBound.reported(next);
        open = next;
        reportOpen?.(next);
      },
    };
  }, _uid);

  const machine = (): PrimitiveSelectState => handle.instance.get() as PrimitiveSelectState;

  // The highlight and the query change without a render, so they are read
  // from the instance's live notifications.
  let activeValue = $state.raw(machine().active);
  let lastQuery = machine().query;
  const stopLive = handle.instance.subscribeLive(() => {
    const current = machine();
    if (current.active !== activeValue) {
      activeValue = current.active;
      onHighlight?.(current.active, { index: handle.api.activeEntry()?.index ?? -1 });
    }
    if (current.query !== lastQuery) {
      lastQuery = current.query;
      onQueryChange?.(current.query);
    }
  });
  onDestroy(stopLive);

  let trigger: HTMLElement | undefined = $state();

  const controller: SelectApi = {
    ...handle.api,
    focus: () => trigger?.focus(),
    setValue(next) {
      if (next === null) {
        handle.api.clear();
        return;
      }
      if (typeof next === "string") {
        handle.api.select(next);
        return;
      }
      handle.api.clear();
      for (const each of next) handle.api.select(each);
    },
    getValue() {
      const current = machine().value;
      if (current === null || current === undefined) return undefined;
      return typeof current === "string" ? current : [...current];
    },
  };

  /** The primitive's api plus `focus`, `setValue` and `getValue`. */
  export function api(): SelectApi {
    return controller;
  }

  const root = $derived(handle.part("root"));
  const rootState = $derived(handle.state as { values?: readonly string[]; text?: string; value?: SelectValueState["value"]; query?: string });
  const button = $derived(handle.part("button"));
  const valuePart = $derived(handle.part("value"));
  const valueIconPart = $derived(handle.part("icon", { scope: "value" }));
  const clear = $derived(handle.part("clear"));
  const content = $derived(handle.part("content"));
  const input = $derived(handle.part("input"));
  const listbox = $derived(handle.part("listbox"));
  const all = $derived(handle.part("all"));
  const statusPart = $derived(handle.part("status"));

  const allOptions = $derived(split.options.options ?? EMPTY_OPTIONS);
  const selected = $derived(rootState.values ?? []);
  const selectedOption = $derived(
    selected.length === 1 ? allOptions.find((option) => option.value === selected[0]) : undefined,
  );
  const sections = $derived.by(() => {
    handle.revision;
    return handle.api.sections();
  });
  const rowCount = $derived(sections.reduce((count, section) => count + section.options.length, 0));

  const valueState = $derived.by((): SelectValueState => {
    const labels = selected.map(
      (each) => allOptions.find((option) => option.value === each)?.label ?? each,
    );
    return {
      label: selected.length === 0 ? "" : rootState.text || labels.join(", "),
      labels,
      value: rootState.value,
      values: selected,
      placeholder: selected.length === 0,
    };
  });

  const listState = $derived.by((): SelectListState => {
    const status = split.options.status ?? "idle";
    return {
      status,
      query: rootState.query ?? "",
      count: rowCount,
      empty: rowCount === 0,
      loading: status === "loading",
    };
  });

  const portalTarget = $derived(
    typeof container === "function" ? container() : (container ?? undefined),
  );
</script>

{#snippet optionRow(entry: { index: number; option: ListboxOption })}
  {@const optionPart = handle.part("option", { index: entry.index })}
  {@const icon = handle.part("icon", { index: entry.index, scope: "item" })}
  {@const labelPart = handle.part("label", { index: entry.index, scope: "item" })}
  {@const indicatorPart = handle.part("indicator", { index: entry.index, scope: "item" })}
  {#if optionPart}
    {@const optionState = { ...(optionPart.state as unknown as SelectOptionState), active: activeValue === entry.option.value }}
    <svelte:element this={optionPart.tag} use:bindPartAction={{ handle, name: "option", address: { index: entry.index }, revision: handle.revision }} {...partProps(optionPart)}>{#if icon && entry.option.icon !== undefined}<svelte:element this={icon.tag} {...partProps(icon)}><Describe node={entry.option.icon} /></svelte:element>{/if}{#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{#if item}{@render item(entry.option, optionState)}{:else}{entry.option.label}{/if}</svelte:element>{:else if item}{@render item(entry.option, optionState)}{:else}{entry.option.label}{/if}{#if indicatorPart}<svelte:element this={indicatorPart.tag} {...partProps(indicatorPart)}>{#if typeof checkmark === "function"}{@render checkmark()}{:else}{checkmark}{/if}</svelte:element>{/if}</svelte:element>
  {/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    <div data-slot="select-trigger-group">
      {#if button}
        <svelte:element this={button.tag} bind:this={trigger} use:bindPartAction={{ handle, name: "button", revision: handle.revision }} {...partProps(button)}>{#if valueIconPart && selectedOption?.icon !== undefined}<svelte:element this={valueIconPart.tag} {...partProps(valueIconPart)}><Describe node={selectedOption.icon} /></svelte:element>{/if}{#if valuePart}<svelte:element this={valuePart.tag} {...partProps(valuePart)}>{#if selection}{@render selection(valueState)}{:else}{rootState.text ?? ""}{/if}</svelte:element>{/if}</svelte:element>
      {/if}
      {#if clear}
        <svelte:element this={clear.tag} {...partProps(clear)}>{#if typeof clearIcon === "function"}{@render clearIcon()}{:else}{clearIcon}{/if}</svelte:element>
      {/if}
    </div>
    {#if content}
      <svelte:element this={content.tag} use:portal={portalTarget} use:bindPartAction={{ handle, name: "content", revision: handle.revision }} {...partProps(content, { style: "position:fixed;left:0;top:0;margin:0;" })}>{#if input}<svelte:element this={input.tag} use:bindPartAction={{ handle, name: "input", revision: handle.revision }} {...partProps(input, { onchange: () => {} })}></svelte:element>{/if}{#if empty && listState.empty}<div data-part="empty">{@render empty(listState)}</div>{/if}{#if listbox}<svelte:element this={listbox.tag} {...partProps(listbox)}>{#if all}<svelte:element this={all.tag} use:bindPartAction={{ handle, name: "all", revision: handle.revision }} {...partProps(all)}>{selectAllLabel}</svelte:element>{/if}{#each sections as section, index (section.group ?? "section:" + index)}{#if section.group === undefined}{#each section.options as entry (entry.option.value)}{@render optionRow(entry)}{/each}{:else}{@const group = handle.part("group", { index })}{@const groupLabel = handle.part("label", { index, scope: "group" })}{#if group}<svelte:element this={group.tag} {...partProps(group)}>{#if groupLabel}<svelte:element this={groupLabel.tag} {...partProps(groupLabel)}>{section.group}</svelte:element>{/if}{#each section.options as entry (entry.option.value)}{@render optionRow(entry)}{/each}</svelte:element>{/if}{/if}{/each}</svelte:element>{/if}{#if statusPart}<svelte:element this={statusPart.tag} {...partProps(statusPart)}>{#if statusText}{@render statusText(listState)}{:else}{split.options.status ?? ""}{/if}</svelte:element>{/if}</svelte:element>
    {/if}
    {#each selected as selectedValue, index ("carrier:" + selectedValue + ":" + index)}
      {@const carrier = handle.part("carrier", { index })}
      {#if carrier}<svelte:element this={carrier.tag} {...partProps(carrier)}></svelte:element>{/if}
    {/each}
  </svelte:element>
{/if}
