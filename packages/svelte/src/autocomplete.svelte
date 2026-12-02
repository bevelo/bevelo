<script module lang="ts">
  import type { Snippet } from "svelte";
  import type { PrimitiveAutocompleteOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One suggestion row's state, as the `item` snippet receives it. */
  export interface AutocompleteOptionState {
    readonly option: string;
    readonly index: number;
    readonly active: boolean;
    readonly selected: boolean;
  }

  /** Props for `Autocomplete`. `value` and `query` are bindable. */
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
        /** Text shown while `loading` is set. */
        loadingText?: string | Snippet | undefined;
        /** Text shown when no suggestion matches. */
        emptyText?: string | Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Autocomplete` on the headless path: the primitive
  // owns the filter machine and the option window; Svelte owns the elements.
  // The input's live value is the machine's: a rejected edit never lands in
  // the DOM. Focus leaving the wrapper entirely closes the list.
  import { autocompletePrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import { bound } from "./bound.svelte.js";
  import Describe from "./describe.svelte";

  let {
    value = $bindable(), query = $bindable(), item, chevron = "▾", clearIcon = "×",
    loadingText = "Loading", emptyText = "No suggestions", ...rest
  }: AutocompleteProps = $props();

  const split = $derived(splitOptions(autocompletePrimitive, rest));

  const valueBound = bound(value);
  // The field starts from the chosen value, so only a non-empty starting text
  // is the host's.
  const queryBound = bound(query === undefined ? undefined : "");

  const _uid = $props.id();
  const handle = usePrimitive(autocompletePrimitive, () => {
    const report = split.options.onChange ?? split.options.onValueChange;
    const reportInput = split.options.onInput ?? split.options.onQueryChange;
    return {
      ...split.options,
      value: valueBound.option(value),
      defaultValue: value ?? split.options.defaultValue,
      query: queryBound.option(query),
      onChange: (next: string) => {
        valueBound.reported(next);
        value = next;
        report?.(next);
      },
      onValueChange: undefined,
      onInput: (text: string) => {
        queryBound.reported(text);
        query = text;
        reportInput?.(text);
      },
      onQueryChange: undefined,
    };
  }, _uid);

  const api = handle.api;

  // A chosen suggestion fills the field without a typing report; the binding
  // still follows the field.
  $effect(() => {
    handle.revision;
    if (queryBound.hostOwned) return;
    const text = api.text();
    if (text !== query) {
      queryBound.reported(text);
      query = text;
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
    return api.visible();
  });

  const icons = $derived(split.options.optionIcons as Readonly<Record<string, Child>> | undefined);
</script>

{#snippet glyph(content: string | Snippet)}{#if typeof content === "function"}{@render content()}{:else}{content}{/if}{/snippet}

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{split.options.label ?? ""}</svelte:element>{/if}
    {#if inputPart}<svelte:element this={inputPart.tag} use:bindPartAction={{ handle, name: "input", revision: handle.revision }} {...partProps(inputPart, { onchange: () => {} })}></svelte:element>{/if}
    {#if triggerPart}<svelte:element this={triggerPart.tag} {...partProps(triggerPart)}><span aria-hidden="true">{@render glyph(chevron)}</span></svelte:element>{/if}
    {#if clearPart}<svelte:element this={clearPart.tag} {...partProps(clearPart)}>{@render glyph(clearIcon)}</svelte:element>{/if}
    {#if popup}
      <svelte:element this={popup.tag} {...partProps(popup)}>
        {#if loadingPart}<svelte:element this={loadingPart.tag} {...partProps(loadingPart)}>{@render glyph(loadingText)}</svelte:element>{/if}
        {#if emptyPart}<svelte:element this={emptyPart.tag} {...partProps(emptyPart)}>{@render glyph(emptyText)}</svelte:element>{/if}
        {#if listbox}
          <svelte:element this={listbox.tag} {...partProps(listbox)}>
            {#each rows as option, index (option)}
              {@const optionPart = handle.part("option", { index })}
              {@const iconPart = handle.part("option-icon", { index })}
              {@const textPart = handle.part("option-label", { index })}
              {#if optionPart}
                {@const optionState = optionPart.state as unknown as AutocompleteOptionState}
                <svelte:element this={optionPart.tag} use:bindPartAction={{ handle, name: "option", address: { index }, revision: handle.revision }} {...partProps(optionPart)}>{#if iconPart && icons?.[option] !== undefined}<svelte:element this={iconPart.tag} {...partProps(iconPart)}><Describe node={icons[option]} /></svelte:element>{/if}{#if textPart}<svelte:element this={textPart.tag} {...partProps(textPart)}>{#if item}{@render item(option, optionState)}{:else}{option}{/if}</svelte:element>{:else if item}{@render item(option, optionState)}{:else}{option}{/if}</svelte:element>
              {/if}
            {/each}
          </svelte:element>
        {/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
