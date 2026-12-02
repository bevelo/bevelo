<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type {
    AutocompleteItem,
    MatchSegment,
    PrimitiveAutocompleteApi,
    PrimitiveAutocompleteOptions,
  } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One suggestion row's state, as the `item` snippet receives it. */
  export interface AutocompleteOptionState {
    readonly option: string;
    readonly index: number;
    readonly active: boolean;
    readonly selected: boolean;
    /** The suggestion split around the field's text, so the matched run can be emphasized. */
    readonly segments: readonly MatchSegment[];
  }

  /** The suggestions' state, as the `statusText` and `emptyText` snippets receive it. */
  export interface AutocompleteStatusState {
    /** Whether `status` is "loading" or `loading` is set. */
    readonly loading: boolean;
    /** How many suggestions are visible. */
    readonly count: number;
    /** The field's text. */
    readonly query: string;
    readonly empty: boolean;
    /** The `status` prop, or "loading" / "idle" from `loading`. */
    readonly status: string;
  }

  /** What `api()` returns: the primitive's api plus input focus. */
  export type AutocompleteApi = PrimitiveAutocompleteApi & {
    /** Focuses the input. */
    focus(): void;
  };

  /** Props for `Autocomplete`. `value`, `query` and `open` are bindable. Bind the instance with `bind:this` and call `api()`. */
  export interface AutocompleteProps
    extends PrimitiveProps<
      PrimitiveAutocompleteOptions,
      {
        /** Renders a suggestion's content in place of its text. */
        item?: Snippet<[string, AutocompleteOptionState]> | undefined;
        /** The trigger button's content. */
        chevron?: string | Snippet | undefined;
        /** The clear button's content. */
        clearIcon?: string | Snippet | undefined;
        /** Text shown while loading. */
        loadingText?: string | Snippet | undefined;
        /** Text shown when no suggestion matches. */
        emptyText?: string | Snippet<[AutocompleteStatusState]> | undefined;
        /** Rendered in a `div[role=status][data-part=status]` region inside the popup. */
        statusText?: Snippet<[AutocompleteStatusState]> | undefined;
        /** The field shows its value but never opens, clears or commits. */
        readOnly?: boolean | undefined;
        /** Where the suggestions stand ("idle", "loading", "ready", "error" or the host's own word); "loading" sets `loading`. */
        status?: string | undefined;
        /** Whether the popup is open. */
        open?: boolean | undefined;
        /** Opens the popup on mount. */
        defaultOpen?: boolean | undefined;
        /** Reports every open and close. */
        onOpenChange?: ((open: boolean) => void) | undefined;
        /** ArrowDown on the last suggestion goes to the first, ArrowUp on the first to the last. */
        loop?: boolean | undefined;
        /** Calls `onSubmit` after a suggestion is chosen. */
        submitOnSelect?: boolean | undefined;
        /** Receives the chosen suggestion when `submitOnSelect` is set. */
        onSubmit?: ((value: string) => void) | undefined;
        /** Suggestions with separators and labelled groups; wins over `options`. */
        items?: readonly AutocompleteItem[] | undefined;
        /** The suggestions while the field is blank. */
        emptyItems?: readonly AutocompleteItem[] | undefined;
        /** The input's placeholder text. */
        placeholder?: string | undefined;
        /** The input's form field name. */
        name?: string | undefined;
        /** Id of a form elsewhere on the page that the input belongs to. */
        form?: string | undefined;
        required?: boolean | undefined;
        /** Reports the highlighted suggestion and its index among the visible ones. */
        onHighlight?:
          | ((value: string | undefined, details: { readonly index: number }) => void)
          | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Autocomplete` on the headless path: the primitive
  // owns the filter machine and the option window; Svelte owns the elements.
  // The input's live value is the machine's: a rejected edit never lands in
  // the DOM. Focus leaving the wrapper entirely closes the list.
  //
  // Read-only, open state, looping, submit and grouped items wrap the
  // primitive's api: a read-only field is closed again in the same
  // notification that opened it, and a controlled `open` is restored the same
  // way after a gesture changes it.
  import { onDestroy, untrack } from "svelte";
  import {
    autocompleteItemValues,
    autocompleteLoopStep,
    autocompletePrimitive,
    autocompleteSections,
    matchSegments,
  } from "@bevelo/core";
  import type { Child, PrimitiveAutocompleteState } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import { bound } from "./bound.svelte.js";
  import Describe from "./describe.svelte";

  let {
    value = $bindable(), query = $bindable(), open = $bindable(), item, chevron = "▾", clearIcon = "×",
    loadingText = "Loading", emptyText = "No suggestions", statusText,
    readOnly = false, status, defaultOpen = false, onOpenChange, loop = false,
    submitOnSelect = false, onSubmit, items, emptyItems, placeholder, name, form, required, onHighlight,
    ...rest
  }: AutocompleteProps = $props();

  const split = $derived(splitOptions(autocompletePrimitive, rest));

  const valueBound = bound(value);
  // The field starts from the chosen value, so only a non-empty starting text
  // is the host's.
  const queryBound = bound(query === undefined ? undefined : "");
  const openBound = bound(open);

  // The field's text, tracked here so `emptyItems` can depend on it before the
  // instance exists.
  let text = $state(untrack(() => query ?? value ?? split.options.defaultValue ?? ""));
  const source = $derived(
    text.trim() === "" && emptyItems !== undefined ? emptyItems : items,
  );
  const sourceValues = $derived(source === undefined ? undefined : autocompleteItemValues(source));

  const _uid = $props.id();
  const handle = usePrimitive(autocompletePrimitive, () => {
    const report = split.options.onChange;
    const reportInput = split.options.onInput;
    return {
      ...split.options,
      ...(sourceValues === undefined ? {} : { options: sourceValues }),
      loading: split.options.loading === true || status === "loading" ? true : split.options.loading,
      value: valueBound.option(value),
      defaultValue: value ?? split.options.defaultValue,
      query: queryBound.option(query),
      onChange: (next: string) => {
        valueBound.reported(next);
        value = next;
        report?.(next);
        if (submitOnSelect && next !== "") onSubmit?.(next);
      },
      onInput: (next: string) => {
        queryBound.reported(next);
        query = next;
        reportInput?.(next);
      },
    };
  }, _uid);

  const machine = (): PrimitiveAutocompleteState => handle.instance.get() as PrimitiveAutocompleteState;

  // Open and highlight transitions, read synchronously from the instance so a
  // read-only field never shows an open frame and every transition is reported.
  let active = $state.raw(machine().active);
  let reportedOpen = false;
  const stopLive = handle.instance.subscribeLive(() => {
    const current = machine();
    if (current.open && readOnly) {
      handle.api.close();
      return;
    }
    if (current.active !== active) {
      active = current.active;
      onHighlight?.(current.active, {
        index: current.active === undefined ? -1 : handle.api.visible().indexOf(current.active),
      });
    }
    if (current.open !== reportedOpen) {
      reportedOpen = current.open;
      openBound.reported(current.open);
      open = current.open;
      onOpenChange?.(current.open);
    }
  });
  onDestroy(stopLive);

  // Starting open is the initial state, not a transition to report.
  untrack(() => {
    if (readOnly || !(open === true || (open === undefined && defaultOpen))) return;
    reportedOpen = true;
    handle.api.open();
    reportedOpen = handle.api.isOpen();
  });

  // A controlled `open` brings the instance back after a gesture moves it.
  $effect(() => {
    handle.revision;
    const wanted = openBound.option(open);
    untrack(() => {
      if (wanted === undefined || wanted === handle.api.isOpen()) return;
      if (wanted) handle.api.open();
      else handle.api.close();
    });
  });

  let inputElement: HTMLElement | undefined = $state();

  const controller: AutocompleteApi = {
    ...handle.api,
    focus: () => inputElement?.focus(),
  };

  /** The primitive's api plus `focus`. */
  export function api(): AutocompleteApi {
    return controller;
  }

  // A chosen suggestion fills the field without a typing report; the binding
  // still follows the field.
  $effect(() => {
    handle.revision;
    const current = handle.api.text();
    text = current;
    if (queryBound.hostOwned) return;
    if (current !== query) {
      queryBound.reported(current);
      query = current;
    }
  });

  const root = $derived(handle.part("root"));
  const labelPart = $derived(handle.part("label"));
  const inputPart = $derived(handle.part("input"));
  const triggerPart = $derived(handle.part("trigger"));
  const clearPart = $derived(handle.part("clear"));
  const loadingPart = $derived(handle.part("loading"));
  const emptyPart = $derived(handle.part("empty"));
  const listbox = $derived(handle.part("listbox"));
  const popup = $derived(handle.part("popup"));

  const rows = $derived.by(() => {
    handle.revision;
    return handle.api.visible();
  });
  const sections = $derived(source === undefined ? undefined : autocompleteSections(source, rows));
  const groupIdBase = $derived(handle.api.listboxId() + "-group-");

  const icons = $derived(split.options.optionIcons as Readonly<Record<string, Child>> | undefined);

  const statusState = $derived.by((): AutocompleteStatusState => {
    const resolved = status ?? (split.options.loading === true ? "loading" : "idle");
    return {
      loading: resolved === "loading",
      count: rows.length,
      query: text,
      empty: rows.length === 0,
      status: resolved,
    };
  });

  function onRootKeydown(event: KeyboardEvent): void {
    const host = split.attrs["onkeydown"];
    if (typeof host === "function") (host as (event: KeyboardEvent) => void)(event);
    if (event.defaultPrevented) return;
    if (readOnly) {
      if (["ArrowDown", "ArrowUp", "Enter", "PageDown", "PageUp"].includes(event.key)) {
        event.preventDefault();
      }
      return;
    }
    if (!loop || !handle.api.isOpen()) return;
    const step = autocompleteLoopStep(event.key, handle.api.visible(), handle.api.activeOption());
    if (step === undefined) return;
    event.preventDefault();
    handle.api.move(step);
  }
</script>

{#snippet glyph(content: string | Snippet)}{#if typeof content === "function"}{@render content()}{:else}{content}{/if}{/snippet}

{#snippet row(option: string, index: number)}
  {@const optionPart = handle.part("option", { index })}
  {@const iconPart = handle.part("option-icon", { index })}
  {@const textPart = handle.part("option-label", { index })}
  {#if optionPart}
    {@const highlighted = active !== undefined && active === option}
    {@const optionState = { option, index, active: highlighted, selected: highlighted, segments: matchSegments(option, text) }}
    <svelte:element this={optionPart.tag} use:bindPartAction={{ handle, name: "option", address: { index }, revision: handle.revision }} {...partProps(optionPart)}>{#if iconPart && icons?.[option] !== undefined}<svelte:element this={iconPart.tag} {...partProps(iconPart)}><Describe node={icons[option]} /></svelte:element>{/if}{#if textPart}<svelte:element this={textPart.tag} {...partProps(textPart)}>{#if item}{@render item(option, optionState)}{:else}{option}{/if}</svelte:element>{:else if item}{@render item(option, optionState)}{:else}{option}{/if}</svelte:element>
  {/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, { ...split.attrs, onkeydown: onRootKeydown })}>
    {#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{split.options.label ?? ""}</svelte:element>{/if}
    {#if inputPart}<svelte:element this={inputPart.tag} bind:this={inputElement} use:bindPartAction={{ handle, name: "input", revision: handle.revision }} {...partProps(inputPart, { placeholder, name, form, required: required === true ? true : undefined, readonly: readOnly ? true : undefined, "aria-readonly": readOnly ? "true" : undefined, onchange: () => {} })}></svelte:element>{/if}
    {#if triggerPart}<svelte:element this={triggerPart.tag} {...partProps(triggerPart)}><span aria-hidden="true">{@render glyph(chevron)}</span></svelte:element>{/if}
    {#if clearPart && !readOnly}<svelte:element this={clearPart.tag} {...partProps(clearPart)}>{@render glyph(clearIcon)}</svelte:element>{/if}
    {#if popup}
      <svelte:element this={popup.tag} {...partProps(popup)}>
        {#if statusText}<div role="status" data-part="status">{@render statusText(statusState)}</div>{/if}
        {#if loadingPart}<svelte:element this={loadingPart.tag} {...partProps(loadingPart)}>{@render glyph(loadingText)}</svelte:element>{/if}
        {#if emptyPart}<svelte:element this={emptyPart.tag} {...partProps(emptyPart)}>{#if typeof emptyText === "function"}{@render emptyText(statusState)}{:else}{emptyText}{/if}</svelte:element>{/if}
        {#if listbox}
          <svelte:element this={listbox.tag} {...partProps(listbox)}>
            {#if sections === undefined}
              {#each rows as option, index (option)}{@render row(option, index)}{/each}
            {:else}
              {#each sections as section, sectionIndex (sectionIndex)}
                {#if section.kind === "row"}
                  {@render row(section.row.option, section.row.index)}
                {:else if section.kind === "separator"}
                  <div role="separator" data-part="separator"></div>
                {:else}
                  <div role="group" data-part="group" aria-labelledby={groupIdBase + sectionIndex}>
                    <div id={groupIdBase + sectionIndex} data-part="label" data-scope="group">{section.label}</div>
                    {#each section.rows as entry (entry.option)}{@render row(entry.option, entry.index)}{/each}
                  </div>
                {/if}
              {/each}
            {/if}
          </svelte:element>
        {/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
